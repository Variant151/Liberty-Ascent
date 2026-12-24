/**
 * Liberty Ascent — Daily Scheduled Code Sync to Google Drive (Google Apps Script)
 *
 * Runs automatically at 3:00 AM ET and 10:00 PM ET every day (America/New_York,
 * with automatic EST/EDT Daylight Saving Time handling).
 *
 * Folder layout created inside your "Liberty Ascent" Google Drive folder:
 *   Liberty Ascent/
 *     December 17, 2026/
 *       3:00 AM ET/
 *         Liberty-Ascent-2026-12-17-0300-ET.zip
 *         Liberty-Ascent-main/
 *           <all repository files & subfolders>
 *         snapshot-info.json
 *       10:00 PM ET/
 *         Liberty-Ascent-2026-12-17-2200-ET.zip
 *         Liberty-Ascent-main/
 *           <all repository files & subfolders>
 *         snapshot-info.json
 *
 * Quick Setup:
 *   1. Open https://script.google.com -> New project (e.g. "Liberty Ascent Daily Sync").
 *   2. Paste this entire file into Code.gs and save.
 *   3. In Project Settings (gear icon), set Time zone to "(GMT-05:00) Eastern Time - New York".
 *   4. Select `setupTriggers` from the function dropdown and click Run (authorize Drive & URL access).
 *   5. Optionally select `runManualSync` and click Run to test immediately.
 */

var CONFIG = {
  // Your "Liberty Ascent" folder ID in Google Drive.
  // If left blank, the script falls back to finding/creating a root folder named ROOT_FOLDER_NAME.
  ROOT_FOLDER_ID: '1omzojMcMhScKBS-4pW9KmV2kC-j6rMJz',
  ROOT_FOLDER_NAME: 'Liberty Ascent',

  // Source GitHub repository
  GITHUB_OWNER: 'Variant151',
  GITHUB_REPO: 'Liberty-Ascent',
  GITHUB_BRANCH: 'main',

  // Timezone for dated folders, timed subfolders, and daily triggers
  TIMEZONE: 'America/New_York',

  // Optional: If the repo is ever made private, add a Script Property named GITHUB_TOKEN
  // (Project Settings -> Script Properties -> Add script property) with a GitHub PAT.
  GITHUB_TOKEN_PROPERTY: 'GITHUB_TOKEN',
};

/**
 * One-time setup: removes any existing Liberty Ascent sync triggers and creates
 * daily time-driven triggers at 3:00 AM ET and 10:00 PM ET.
 */
function setupTriggers() {
  var managedHandlers = {
    run3amSync: true,
    run10pmSync: true,
  };

  var existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    if (managedHandlers[existing[i].getHandlerFunction()]) {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }

  ScriptApp.newTrigger('run3amSync')
    .timeBased()
    .inTimezone(CONFIG.TIMEZONE)
    .everyDays(1)
    .atHour(3)
    .nearMinute(0)
    .create();

  ScriptApp.newTrigger('run10pmSync')
    .timeBased()
    .inTimezone(CONFIG.TIMEZONE)
    .everyDays(1)
    .atHour(22)
    .nearMinute(0)
    .create();

  Logger.log(
    'Triggers configured in ' +
      CONFIG.TIMEZONE +
      ': run3amSync (3:00 AM ET) and run10pmSync (10:00 PM ET).'
  );
}

/**
 * Removes the scheduled triggers created by setupTriggers().
 */
function removeTriggers() {
  var managedHandlers = {
    run3amSync: true,
    run10pmSync: true,
  };
  var existing = ScriptApp.getProjectTriggers();
  var removed = 0;
  for (var i = 0; i < existing.length; i++) {
    if (managedHandlers[existing[i].getHandlerFunction()]) {
      ScriptApp.deleteTrigger(existing[i]);
      removed++;
    }
  }
  Logger.log('Removed ' + removed + ' trigger(s).');
}

/**
 * Trigger handler for the 3:00 AM ET nightly sync.
 */
function run3amSync() {
  return syncLibertyAscentToDrive('3:00 AM ET');
}

/**
 * Trigger handler for the 10:00 PM ET nightly sync.
 */
function run10pmSync() {
  return syncLibertyAscentToDrive('10:00 PM ET');
}

/**
 * Run on demand to test or capture an ad-hoc snapshot using the current ET time.
 */
function runManualSync() {
  return syncLibertyAscentToDrive(null);
}

/**
 * Core sync routine:
 *   1. Fetches latest commit metadata and repository zipball from GitHub.
 *   2. Gets or creates today's dated folder (e.g. "December 17, 2026") inside "Liberty Ascent".
 *   3. Creates a timed folder inside the day folder (e.g. "3:00 AM ET" or "10:00 PM ET").
 *   4. Uploads the .zip archive, extracted repository files, and snapshot-info.json.
 *
 * @param {string|null} scheduledSlotLabel Optional fixed label ("3:00 AM ET" / "10:00 PM ET").
 * @return {Object} Summary of the uploaded snapshot.
 */
function syncLibertyAscentToDrive(scheduledSlotLabel) {
  var now = new Date();
  var dayFolderName = Utilities.formatDate(now, CONFIG.TIMEZONE, 'MMMM d, yyyy');
  var timeLabel =
    scheduledSlotLabel ||
    Utilities.formatDate(now, CONFIG.TIMEZONE, 'h:mm a') + ' ET';
  var fileStamp = Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy-MM-dd-HHmm');
  var exactEtTimestamp = Utilities.formatDate(
    now,
    CONFIG.TIMEZONE,
    "yyyy-MM-dd'T'HH:mm:ss XXX"
  );

  var rootFolder = getRootFolder_();
  var dayFolder = getOrCreateSubfolder_(rootFolder, dayFolderName);

  // Avoid colliding if a manual re-run happens for an existing slot folder
  var timedFolderName = timeLabel;
  if (dayFolder.getFoldersByName(timedFolderName).hasNext()) {
    var suffix = Utilities.formatDate(now, CONFIG.TIMEZONE, 'HH-mm-ss');
    timedFolderName = timeLabel + ' (' + suffix + ')';
  }
  var timedFolder = dayFolder.createFolder(timedFolderName);

  // Fetch commit metadata + zipball from GitHub
  var commitInfo = fetchLatestCommit_();
  var zipBlob = fetchRepoZipball_(fileStamp);

  // 1. Save portable .zip snapshot directly in the timed folder
  var zipFile = timedFolder.createFile(zipBlob);

  // 2. Extract repository files into a mirrored subfolder (e.g. "Liberty-Ascent-main")
  var extractedRootName = CONFIG.GITHUB_REPO + '-' + CONFIG.GITHUB_BRANCH;
  var extractedRoot = timedFolder.createFolder(extractedRootName);
  var extractedCount = extractZipToFolder_(zipBlob, extractedRoot);

  // 3. Save snapshot metadata JSON
  var metadata = {
    repository: CONFIG.GITHUB_OWNER + '/' + CONFIG.GITHUB_REPO,
    branch: CONFIG.GITHUB_BRANCH,
    commitSha: commitInfo.sha,
    commitShortSha: commitInfo.sha ? commitInfo.sha.substring(0, 7) : '',
    commitMessage: commitInfo.message,
    commitAuthor: commitInfo.author,
    commitDate: commitInfo.date,
    syncedAtET: exactEtTimestamp,
    syncedAtUTC: now.toISOString(),
    dayFolder: dayFolderName,
    timedFolder: timedFolderName,
    zipFileName: zipFile.getName(),
    extractedFolder: extractedRootName,
    extractedFileCount: extractedCount,
  };

  timedFolder.createFile(
    'snapshot-info.json',
    JSON.stringify(metadata, null, 2),
    MimeType.PLAIN_TEXT
  );

  Logger.log(
    'Sync complete: ' +
      dayFolderName +
      ' / ' +
      timedFolderName +
      ' (' +
      extractedCount +
      ' files, commit ' +
      metadata.commitShortSha +
      ')'
  );

  return metadata;
}

/**
 * Resolves the target "Liberty Ascent" Google Drive folder.
 */
function getRootFolder_() {
  if (CONFIG.ROOT_FOLDER_ID) {
    try {
      return DriveApp.getFolderById(CONFIG.ROOT_FOLDER_ID);
    } catch (e) {
      Logger.log(
        'Could not open ROOT_FOLDER_ID (' +
          CONFIG.ROOT_FOLDER_ID +
          '), falling back to folder name "' +
          CONFIG.ROOT_FOLDER_NAME +
          '": ' +
          e
      );
    }
  }

  var matches = DriveApp.getRootFolder().getFoldersByName(
    CONFIG.ROOT_FOLDER_NAME
  );
  if (matches.hasNext()) {
    return matches.next();
  }
  return DriveApp.getRootFolder().createFolder(CONFIG.ROOT_FOLDER_NAME);
}

/**
 * Returns an existing direct subfolder with the given name, or creates it.
 */
function getOrCreateSubfolder_(parentFolder, name) {
  var iter = parentFolder.getFoldersByName(name);
  if (iter.hasNext()) {
    return iter.next();
  }
  return parentFolder.createFolder(name);
}

/**
 * Builds GitHub API request headers (adds Authorization if GITHUB_TOKEN is set).
 */
function getGitHubHeaders_() {
  var headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Liberty-Ascent-Drive-Sync',
  };
  var token = PropertiesService.getScriptProperties().getProperty(
    CONFIG.GITHUB_TOKEN_PROPERTY
  );
  if (token) {
    headers.Authorization = 'Bearer ' + token.trim();
  }
  return headers;
}

/**
 * Fetches latest commit info for the configured branch.
 */
function fetchLatestCommit_() {
  var url =
    'https://api.github.com/repos/' +
    CONFIG.GITHUB_OWNER +
    '/' +
    CONFIG.GITHUB_REPO +
    '/commits/' +
    encodeURIComponent(CONFIG.GITHUB_BRANCH);

  var response = UrlFetchApp.fetch(url, {
    headers: getGitHubHeaders_(),
    muteHttpExceptions: true,
  });

  if (response.getResponseCode() !== 200) {
    Logger.log(
      'Warning: GitHub commit metadata request returned HTTP ' +
        response.getResponseCode()
    );
    return { sha: '', message: '', author: '', date: '' };
  }

  var data = JSON.parse(response.getContentText());
  return {
    sha: data.sha || '',
    message: data.commit && data.commit.message ? data.commit.message : '',
    author:
      data.commit && data.commit.author && data.commit.author.name
        ? data.commit.author.name
        : '',
    date:
      data.commit && data.commit.author && data.commit.author.date
        ? data.commit.author.date
        : '',
  };
}

/**
 * Downloads the repository zipball from GitHub as a Blob.
 */
function fetchRepoZipball_(fileStamp) {
  var url =
    'https://api.github.com/repos/' +
    CONFIG.GITHUB_OWNER +
    '/' +
    CONFIG.GITHUB_REPO +
    '/zipball/' +
    encodeURIComponent(CONFIG.GITHUB_BRANCH);

  var response = UrlFetchApp.fetch(url, {
    headers: getGitHubHeaders_(),
    followRedirects: true,
    muteHttpExceptions: true,
  });

  var code = response.getResponseCode();
  if (code !== 200) {
    throw new Error(
      'Failed to download GitHub zipball (HTTP ' +
        code +
        '): ' +
        response.getContentText().substring(0, 300)
    );
  }

  var zipName = CONFIG.GITHUB_REPO + '-' + fileStamp + '-ET.zip';
  var blob = response.getBlob();
  blob.setName(zipName);
  blob.setContentType('application/zip');
  return blob;
}

/**
 * Extracts a GitHub zipball blob into targetFolder, stripping the top-level
 * "<owner>-<repo>-<sha>/" prefix and mirroring all subdirectories.
 *
 * @param {Blob} zipBlob
 * @param {Folder} targetFolder
 * @return {number} Number of extracted files written.
 */
function extractZipToFolder_(zipBlob, targetFolder) {
  var entries = Utilities.unzip(zipBlob);
  var folderCache = { '': targetFolder };
  var fileCount = 0;

  for (var i = 0; i < entries.length; i++) {
    var entry = entries[i];
    var fullPath = entry.getName();

    // Skip directory entries (paths ending with '/')
    if (!fullPath || fullPath.charAt(fullPath.length - 1) === '/') {
      continue;
    }

    // Strip GitHub's leading "<owner>-<repo>-<sha>/" folder prefix
    var firstSlash = fullPath.indexOf('/');
    var relativePath =
      firstSlash !== -1 ? fullPath.substring(firstSlash + 1) : fullPath;
    if (!relativePath) {
      continue;
    }

    var parts = relativePath.split('/');
    var fileName = parts.pop();
    var parentFolder = ensureNestedFolder_(targetFolder, parts, folderCache);

    entry.setName(fileName);
    parentFolder.createFile(entry);
    fileCount++;
  }

  return fileCount;
}

/**
 * Ensures nested subdirectories exist under rootFolder, using a cache to avoid
 * redundant Drive API lookups.
 */
function ensureNestedFolder_(rootFolder, pathParts, cache) {
  var currentPath = '';
  var currentFolder = rootFolder;

  for (var i = 0; i < pathParts.length; i++) {
    var segment = pathParts[i];
    if (!segment) {
      continue;
    }
    currentPath = currentPath ? currentPath + '/' + segment : segment;
    if (cache[currentPath]) {
      currentFolder = cache[currentPath];
    } else {
      currentFolder = getOrCreateSubfolder_(currentFolder, segment);
      cache[currentPath] = currentFolder;
    }
  }

  return currentFolder;
}
