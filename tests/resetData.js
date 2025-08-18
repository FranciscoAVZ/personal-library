const fs = require('fs');
const path = require('path');

const base = path.join(__dirname, '..');
const USERS = path.join(base, 'users.json');
const BOOKS = path.join(base, 'books.json');
const HISTORY = path.join(base, 'history.json');

function writeEmpty(file) {
  try {
    fs.writeFileSync(file, '[]', 'utf8');
    console.log(`Reescrito: ${file}`);
  } catch (e) {
    console.error(`Error escribiendo ${file}`, e);
  }
}

writeEmpty(USERS);
writeEmpty(BOOKS);
writeEmpty(HISTORY);

console.log('Reset de datos completado.');
