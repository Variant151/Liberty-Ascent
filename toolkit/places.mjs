/**
 * The one directory of town offices, state offices and hospitals. A letter or script that
 * needs a recipient asks here, so an address is corrected in one place (places-data.mjs).
 * Everything ships with the page: a choice of town, office or hospital is never looked up
 * online or sent anywhere.
 */
import { CT_TOWNS } from '../benefits/ct-towns.mjs';
import { DSS_CENTERS, HEALTH, HOSPITALS, STATE_OFFICES, TOWN_OFFICES } from './places-data.mjs';

const TOWN_IDS = new Map(Object.entries(CT_TOWNS).map(([id, name]) => [name, id]));
/** Town choices by name, the same way the shared details keep a town. */
export const TOWN_NAMES = Object.fromEntries([...TOWN_IDS.keys()].map(name => [name, name]));

const LEADERS = { selectmen: 'Selectmen\u2019s Office', mayor: 'Mayor\u2019s Office', townManager: 'Town Manager\u2019s Office', cityManager: 'City Manager\u2019s Office' };
const DEPARTMENTS = {
  clerk: { name: 'Town Clerk', about: 'records and licenses', source: ['CT Secretary of the State: Town clerks (PDF)', 'https://portal.ct.gov/-/media/sots/electionservices/town-clerk/2024/tc-list-5-3-2024.pdf'] },
  leader: { about: 'town-wide concerns', source: ['CT OPM: Town leaders (PDF)', 'https://portal.ct.gov/-/media/OPM/IGPP/Municipal-Directories/Chief-Executive-Officer-Listing.pdf'] },
  assessor: { name: 'Assessor\u2019s Office', about: 'property values and exemptions', source: ['CT OPM: Assessors (PDF)', 'https://portal.ct.gov/-/media/OPM/IGPP/Municipal-Directories/Assessor-Directory.pdf'] },
  tax: { name: 'Tax Collector\u2019s Office', about: 'property and car tax bills', source: ['CT OPM: Tax collectors (PDF)', 'https://portal.ct.gov/-/media/OPM/IGPP/Municipal-Directories/Tax-Collector-List.pdf'] },
  building: { name: 'Building Department', about: 'permits and unsafe buildings', source: ['CT DAS: Building officials (PDF)', 'https://portal.ct.gov/-/media/das/oedm/bo-list/bolist.pdf'] },
  health: { about: 'public health concerns', source: ['CT GIS: Local health department map', 'https://www.arcgis.com/home/item.html?id=5dabcb933a534b7696426e7095b5f05e'] },
  aging: { name: 'Municipal Agent for Aging', about: 'help for older adults', source: ['CT Open Data: Municipal agents for aging', 'https://data.ct.gov/d/dsrn-u9nm'] },
};

/**
 * The office for a town and department, or a state office. `address` is blank when no
 * official list gives one, and `hall` is true when it is the town hall's.
 */
export function findOffice(town, id = '') {
  if (Object.hasOwn(DEPARTMENTS, id)) {
    const offices = TOWN_OFFICES[TOWN_IDS.get(town)];
    if (!offices?.[id]) return null;
    const { name, about, source } = DEPARTMENTS[id];
    const office = id === 'health' ? HEALTH[offices.health] : offices[id];
    return {
      // Shared health districts already carry their own name.
      to: id === 'health' ? [office.name] : [`${town} ${name ?? LEADERS[office.type]}`],
      name: office.name ?? name ?? LEADERS[office.type], about, source, phone: office.phone ?? '',
      address: office.hall ? offices.hall : office.address ?? '', hall: office.hall === true,
    };
  }
  const [kind, key] = id.split(':');
  if (kind === 'state' && Object.hasOwn(STATE_OFFICES, key)) {
    const { name, about, address, phone = '', url } = STATE_OFFICES[key];
    return { to: [name], name, about, address, phone, source: [name, url], hall: false };
  }
  if (kind === 'dss' && Object.hasOwn(DSS_CENTERS, key)) {
    const { name, address } = DSS_CENTERS[key];
    return { to: ['DSS Resource Center'], name, address, phone: STATE_OFFICES.dss.phone, source: ['CT DSS: Contact and offices', STATE_OFFICES.dss.url], hall: false, dropOff: true };
  }
  return null;
}

/** Department choices for one town. Empty until a town is chosen. */
export function townOfficeGroups(town) {
  const choices = Object.keys(DEPARTMENTS).map(id => [id, findOffice(town, id)]).filter(([, office]) => office);
  return choices.length ? [[`In ${town}`, Object.fromEntries(choices.map(([id, { name, about }]) => [id, `${name}: ${about}`]))]] : [];
}

/** Every office a letter can go to: the town's own, then the state's. */
export function officeGroups(town) {
  return [
    ...townOfficeGroups(town),
    ['State offices', Object.fromEntries(Object.entries(STATE_OFFICES).map(([id, { name, about }]) => [`state:${id}`, `${name}: ${about}`]))],
    ['DSS offices for dropping off papers', Object.fromEntries(Object.entries(DSS_CENTERS).map(([id, { name }]) => [`dss:${id}`, name]))],
  ];
}

export const findHospital = name => HOSPITALS.find(hospital => hospital.name === name) ?? null;

/** Hospitals grouped by town, with the person's own town first. */
export function hospitalGroups(town) {
  const groups = Object.groupBy
    ? Object.groupBy(HOSPITALS, hospital => hospital.town)
    : HOSPITALS.reduce((all, hospital) => { (all[hospital.town] ??= []).push(hospital); return all; }, {});
  return Object.entries(groups).sort(([a], [b]) => (b === town) - (a === town) || a.localeCompare(b))
    .map(([name, hospitals]) => [name, Object.fromEntries(hospitals.map(hospital => [hospital.name, hospital.name]))]);
}
