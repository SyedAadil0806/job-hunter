import assert from 'node:assert/strict';
import { test } from 'node:test';
import { companyKey } from './company-key';
import { parseCsv, parseLinkedInConnections } from './linkedin-csv';

test('company names match across legal forms and generic words', () => {
  assert.equal(companyKey('Acme Technologies FZ-LLC'), companyKey('Acme'));
  assert.equal(companyKey('Careem'), companyKey('Careem FZ LLC'));
  assert.equal(companyKey('Tabby (Tabby FZ LLC)'), companyKey('tabby'));
  assert.equal(companyKey('Noon.com'), 'noon com');
  assert.notEqual(companyKey('Acme'), companyKey('Acme Bank'));
  assert.equal(companyKey('Tech Group'), 'tech group'); // nothing left after generic words: keep the name
  assert.equal(companyKey(''), '');
});

test('reads quoted CSV fields with commas, quotes and line breaks', () => {
  assert.deepEqual(parseCsv('a,"b, c","say ""hi""","two\nlines"\r\nx,y'), [
    ['a', 'b, c', 'say "hi"', 'two\nlines'],
    ['x', 'y'],
  ]);
});

test("reads LinkedIn's Connections.csv, skipping the notes and people with no company", () => {
  const file = [
    'Notes:',
    '"When exporting your connection data, you may notice that some of the email addresses are missing."',
    '',
    'First Name,Last Name,URL,Email Address,Company,Position,Connected On',
    'Sara,Ahmed,https://www.linkedin.com/in/sara-ahmed,,Acme Technologies FZ-LLC,"Software Engineer, Platform",01 Dec 2026',
    'Omar,Ali,https://www.linkedin.com/in/omar,omar@example.com,,Student,15 Mar 2025',
  ].join('\n');
  const list = parseLinkedInConnections(file);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0], {
    firstName: 'Sara',
    lastName: 'Ahmed',
    linkedinUrl: 'https://www.linkedin.com/in/sara-ahmed',
    email: undefined,
    company: 'Acme Technologies FZ-LLC',
    position: 'Software Engineer, Platform',
    connectedOn: new Date(Date.UTC(2026, 11, 1)),
  });
});

test('a file that is not Connections.csv gives a clear error', () => {
  assert.throws(() => parseLinkedInConnections('Name,Job\nA,B'), /First Name/);
});
