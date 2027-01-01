import assert from 'node:assert/strict';
import test from 'node:test';
import { CT_TOWNS } from '../benefits/ct-towns.mjs';
import { emptyToolkit } from '../toolkit/facts.mjs';
import { DSS_CENTERS, HEALTH, HOSPITALS, STATE_OFFICES, TOWN_OFFICES } from '../toolkit/places-data.mjs';
import { TOWN_NAMES, findHospital, findOffice, hospitalGroups, officeGroups, townOfficeGroups } from '../toolkit/places.mjs';
import { buildDocument, enterValue, findTool, toolValues } from '../toolkit/tools.mjs';
import { toText } from '../toolkit/render.mjs';

const ADDRESS = /\d[^]*\n[A-Z][A-Za-z ]+, CT 06\d{3}(-\d{4})?$/;
const PHONE = /^(\([2-9]\d\d\) [2-9]\d\d-\d{4}( x\d+)?|1-8\d\d-\d{3}-\d{4})$/;
const enter = (toolkit, toolId, fieldId, value) => {
  const tool = findTool(toolId);
  enterValue(toolkit, tool, tool.fields.find(({ id }) => id === fieldId), value);
};
const written = (toolkit, id) => toText(buildDocument(findTool(id), toolkit));

test('all 169 towns have a clerk and a health department to write to', () => {
  assert.deepEqual(Object.keys(TOWN_OFFICES).sort(), Object.keys(CT_TOWNS).sort());
  for (const town of Object.keys(TOWN_NAMES)) {
    for (const id of ['clerk', 'health']) {
      const office = findOffice(town, id);
      assert.match(office.address, ADDRESS, `${town} ${id}`);
      assert.match(office.phone, PHONE, `${town} ${id}`);
    }
  }
});

test('every address and phone is complete or left out', () => {
  for (const town of Object.keys(TOWN_NAMES)) {
    for (const [, offices] of townOfficeGroups(town)) {
      for (const id of Object.keys(offices)) {
        const { to, address, phone } = findOffice(town, id);
        assert.ok(address || phone, `${town} ${id} has nothing to show`);
        if (address) assert.match(address, ADDRESS, `${town} ${id}`);
        if (phone) assert.match(phone, PHONE, `${town} ${id}`);
        assert.doesNotMatch(to.join() + offices[id], /undefined|\u2014/);
      }
    }
  }
  for (const place of [...Object.values(STATE_OFFICES), ...Object.values(DSS_CENTERS), ...Object.values(HEALTH), ...HOSPITALS]) {
    assert.match(place.address, ADDRESS, place.name);
    if (place.phone) assert.match(place.phone, PHONE, place.name);
    for (const url of [place.url, place.info, place.apply].filter(Boolean)) assert.match(url, /^https:\/\//);
  }
});

test('the directory holds offices, not people', () => {
  assert.doesNotMatch(JSON.stringify([TOWN_OFFICES, HEALTH, STATE_OFFICES, DSS_CENTERS, HOSPITALS]), /@|\b(Mr|Ms|Mrs|Dr)\. /);
  // These towns list a volunteer or what looks like a home for this job.
  for (const town of ['Bridgewater', 'Beacon Falls', 'Putnam']) assert.equal(findOffice(town, 'aging'), null);
});

test('an unknown town or office finds nothing', () => {
  for (const [town, id] of [['', 'clerk'], ['Atlantis', 'clerk'], ['Norwich', ''], ['Norwich', undefined], ['Norwich', 'state:nope'], ['Norwich', 'constructor']]) assert.equal(findOffice(town, id), null);
  assert.equal(officeGroups('').length, 2);
  assert.equal(officeGroups('Norwich')[0][0], 'In Norwich');
  assert.equal(findHospital('Example Hospital'), null);
  for (const { town } of HOSPITALS) assert.ok(Object.hasOwn(TOWN_NAMES, town), town);
  assert.equal(hospitalGroups('Norwich')[0][0], 'Norwich');
  assert.equal(hospitalGroups().flatMap(([, group]) => Object.keys(group)).length, HOSPITALS.length);
});

test('choosing a town and department fills in the letter', () => {
  const toolkit = { ...emptyToolkit(), facts: { town: 'Hartford' } };
  enter(toolkit, 'office-letter', 'office', 'assessor');
  assert.match(written(toolkit, 'office-letter'), /Hartford Assessor\u2019s Office\nCity Hall\n550 Main Street, Room 108\nHartford, CT 06103/);
  // A new town keeps the department and replaces even an address the person had edited.
  enter(toolkit, 'office-letter', 'recipientAddress', '1 Old Street');
  enter(toolkit, 'office-letter', 'officeTown', 'Bristol');
  assert.match(written(toolkit, 'office-letter'), /Bristol Assessor\u2019s Office\nCity Hall\n111 North Main Street\nBristol, CT 06010/);
  assert.equal(toolkit.facts.town, 'Hartford', 'writing to another town doesn\u2019t move the person');
  enter(toolkit, 'office-letter', 'recipient', 'Zoning Office');
  assert.match(written(toolkit, 'office-letter'), /Zoning Office\nCity Hall/);
});

test('an address we could not confirm stays blank and the steps say so', () => {
  const steps = (officeTown, office) => findTool('office-letter').send({ officeTown, office }).steps.join('\n');
  assert.equal(findOffice('Norwich', 'assessor').address, '');
  assert.match(steps('Norwich', 'assessor'), /couldn\u2019t confirm/);
  assert.match(steps('Bristol', 'assessor'), /town hall\u2019s address/);
  assert.doesNotMatch(steps('Bristol', 'clerk'), /town hall\u2019s|couldn\u2019t confirm/);
  assert.match(steps('', 'dss:norwich'), /in person/);
  assert.match(steps(), /Call the office first/);
});

test('choosing a hospital fills in every bill letter', () => {
  const toolkit = emptyToolkit();
  enter(toolkit, 'hospital-aid', 'hospital', 'Hartford Hospital');
  assert.match(written(toolkit, 'hospital-aid'), /Hartford Hospital\nFinancial Assistance Office\n80 Seymour Street\nHartford, CT/);
  assert.match(written(toolkit, 'bill-dispute'), /Hartford Hospital\nBilling Office\n80 Seymour Street/);
  assert.match(findTool('hospital-aid').send(toolValues(findTool('hospital-aid'), toolkit)).steps[0], /1-877-442-2455/);
  // An address typed for one hospital never follows the person to another.
  enter(toolkit, 'bill-dispute', 'billAddress', 'PO Box 1\nHartford, CT 06101');
  enter(toolkit, 'hospital-aid', 'hospital', 'Griffin Hospital');
  assert.match(written(toolkit, 'bill-dispute'), /Griffin Hospital\nBilling Office\n130 Division Street\nDerby/);
  // A provider we don't know gets no address.
  enter(toolkit, 'bill-dispute', 'billProvider', 'Example Clinic');
  assert.doesNotMatch(written(toolkit, 'bill-dispute') + written(toolkit, 'hospital-aid'), /Division Street/);
  // The hospital's address never lands on an insurer's letter.
  enter(toolkit, 'bill-dispute', 'hospital', 'Griffin Hospital');
  enter(toolkit, 'bill-dispute', 'problem', 'denied');
  assert.doesNotMatch(written(toolkit, 'bill-dispute'), /Division Street/);
});

test('the call planner finds the number for a town office or hospital', () => {
  const toolkit = { ...emptyToolkit(), facts: { town: 'Bristol' } };
  assert.match(written(toolkit, 'call-planner'), /DSS Benefits Center\nNumber: 1-855-626-6632/);
  enter(toolkit, 'call-planner', 'number', '555');
  enter(toolkit, 'call-planner', 'agency', 'town');
  assert.match(written(toolkit, 'call-planner'), /Number: \[Phone number\]/);
  enter(toolkit, 'call-planner', 'office', 'clerk');
  assert.match(written(toolkit, 'call-planner'), /Calling: Bristol Town Clerk\nNumber: \(860\) 584-6200/);
  enter(toolkit, 'call-planner', 'agency', 'hospital');
  enter(toolkit, 'call-planner', 'hospital', 'Griffin Hospital');
  assert.match(written(toolkit, 'call-planner'), /Griffin Hospital, financial assistance\nNumber: \(203\) 732-9764/);
});
