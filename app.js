const express = require('express');
const fs = require('fs');
const path = require('path');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = __dirname;
const BOOKS_FILE = path.join(DATA_DIR, 'books.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');


app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.set('view engine', 'ejs');

// Sesiones seguras
app.use(session({
  name: 'personal-library.sid',
  secret: process.env.SESSION_SECRET || 'cambia_esto_por_una_clave_segura',
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, maxAge: 30*60*1000 }
}));

function safeRead(filePath) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const text = fs.readFileSync(filePath, 'utf8');
    return text ? JSON.parse(text) : [];
  } catch (e) {
    console.error('Error leyendo', filePath, e);
    return [];
  }
}
function safeWrite(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

let books = safeRead(BOOKS_FILE);
let users = safeRead(USERS_FILE);
let history = safeRead(HISTORY_FILE);

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2,8);
}

// Inicializar IDs y tags
books = books.map(b => {
  if (!b.id) b.id = generateId();
  if (!b.userId) b.userId = null;
  if (!b.tags) b.tags = [];
  if (!('note' in b)) b.note = '';
  return b;
});
safeWrite(BOOKS_FILE, books);

app.use((req, res, next) => {
  res.locals.user = req.session && req.session.user ? req.session.user : null;
  next();
});

function ensureAuthenticated(req, res, next) {
  if (req.session && req.session.user) return next();
  req.session.returnTo = req.originalUrl;
  return res.redirect('/login');
}

function addHistory(userId, action, bookId = null, details = '') {
  const entry = { id: generateId(), userId, action, bookId, details, when: new Date().toISOString() };
  history.unshift(entry);
  safeWrite(HISTORY_FILE, history);
}


const upload = multer({
  dest: path.join(__dirname, 'public', 'uploads'),
  limits: { fileSize: 1024*1024*2 }
});


app.get('/register', (req,res) => {
  if (req.session && req.session.user) return res.redirect('/books');
  res.render('register', { error: null });
});

app.post('/register', async (req,res) => {
  const { email, name, password } = req.body;
  if (!email || !password || !name) return res.render('register',{error:'Todos los campos son requeridos'});
  const existing = users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (existing) return res.render('register',{error:'Email ya registrado'});
  const hashed = await bcrypt.hash(password,10);
  const newUser = { id: generateId(), email, name, passwordHash: hashed, avatar:null, resetToken:null, resetTokenExpiry:null };
  users.push(newUser);
  safeWrite(USERS_FILE, users);
  req.session.user = { id: newUser.id, email:newUser.email, name:newUser.name, avatar:newUser.avatar };
  res.redirect('/books');
});

app.get('/login', (req,res) => {
  if (req.session && req.session.user) return res.redirect('/books');
  res.render('login',{error:null, expired:false});
});

app.post('/login', async (req,res) => {
  const { email, password } = req.body;
  const user = users.find(u => u.email.toLowerCase() === (email||'').toLowerCase());
  if (!user) return res.render('login',{error:'Credenciales inválidas', expired:false});
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.render('login',{error:'Credenciales inválidas', expired:false});
  req.session.user = { id:user.id, email:user.email, name:user.name, avatar:user.avatar };
  res.redirect('/books');
});

app.get('/logout', (req,res) => {
  req.session.destroy(()=> {
    res.clearCookie('personal-library.sid');
    res.redirect('/login');
  });
});


app.get('/profile', ensureAuthenticated, (req,res) => {
  const user = users.find(u=>u.id===req.session.user.id);
  res.render('profile',{user, message:null, error:null});
});

app.post('/profile', ensureAuthenticated, upload.single('avatar'), (req,res) => {
  const user = users.find(u=>u.id===req.session.user.id);
  if (req.body.name) user.name = req.body.name;
  if (req.file) user.avatar = '/uploads/'+req.file.filename;
  safeWrite(USERS_FILE, users);
  req.session.user.name = user.name;
  req.session.user.avatar = user.avatar;
  res.render('profile',{user, message:'Perfil actualizado', error:null});
});

app.post('/profile/password', ensureAuthenticated, async (req,res) => {
  const { currentPassword, newPassword } = req.body;
  const user = users.find(u=>u.id===req.session.user.id);
  const ok = await bcrypt.compare(currentPassword||'', user.passwordHash);
  if (!ok) return res.render('profile',{user, message:null, error:'Contraseña actual incorrecta'});
  user.passwordHash = await bcrypt.hash(newPassword,10);
  safeWrite(USERS_FILE, users);
  res.render('profile',{user, message:'Contraseña cambiada', error:null});
});


function userBooks(userId) {
  return books.filter(b=>b.userId===userId);
}

// API para AJAX
app.get('/api/books', ensureAuthenticated, (req,res)=>{
  const userId = req.session.user.id;
  let items = books.filter(b=>b.userId===userId);
  // Filtros
  const q = (req.query.q||'').toLowerCase();
  const genre = req.query.genre || '';
  const era = req.query.era || '';
  if(q) items = items.filter(b=>b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q));
  if(genre) items = items.filter(b=>b.genre === genre);
  if(era) items = items.filter(b=>b.era === era);

  // Paginación
  const page = parseInt(req.query.page) || 1;
  const pageSize = parseInt(req.query.pageSize) || 5;
  const total = items.length;
  const pagedItems = items.slice((page-1)*pageSize, page*pageSize);

  res.json({ total, items: pagedItems, page, pageSize });
});

// Formulario nuevo libro
app.get('/books/new', ensureAuthenticated, (req,res)=>{
  res.render('form',{action:'/books', book:{}, title:'Agregar Libro'});
});

app.post('/books', ensureAuthenticated, (req,res)=>{
  const userId = req.session.user.id;
  const title = (req.body.title||'').trim();
  if(!title) return res.send('Título requerido');
  const dup = books.find(b=>b.userId===userId && b.title.toLowerCase()===title.toLowerCase());
  if(dup) return res.send('Ya tienes un libro con ese título');
  const newBook = {
    id: generateId(),
    userId,
    title,
    author: req.body.author||'',
    year: req.body.year||'',
    era: req.body.era||'',
    genre: req.body.genre||'',
    tags: (req.body.tags||'').split(',').map(t=>t.trim()).filter(Boolean),
    note: req.body.note||''
  };
  books.push(newBook);
  safeWrite(BOOKS_FILE, books);
  addHistory(userId,'create',newBook.id,`Creó ${newBook.title}`);
  res.redirect('/books');
});

// Formulario editar libro
app.get('/books/edit/:id', ensureAuthenticated, (req,res)=>{
  const book = books.find(b=>b.id===req.params.id && b.userId===req.session.user.id);
  if(!book) return res.send('Libro no encontrado');
  res.render('form',{action:`/books/edit/${book.id}`, book, title:'Editar Libro'});
});

app.post('/books/edit/:id', ensureAuthenticated, (req,res)=>{
  const book = books.find(b=>b.id===req.params.id && b.userId===req.session.user.id);
  if(!book) return res.send('Libro no encontrado');
  book.title = (req.body.title||book.title).trim();
  book.author = req.body.author||book.author;
  book.year = req.body.year||book.year;
  book.era = req.body.era||book.era;
  book.genre = req.body.genre||book.genre;
  book.tags = (req.body.tags||'').split(',').map(t=>t.trim()).filter(Boolean);
  book.note = req.body.note||book.note;
  safeWrite(BOOKS_FILE, books);
  addHistory(req.session.user.id,'edit',book.id,`Editó ${book.title}`);
  res.redirect('/books');
});

// Borrar libro
app.post('/books/delete/:id', ensureAuthenticated, (req,res)=>{
  const index = books.findIndex(b=>b.id===req.params.id && b.userId===req.session.user.id);
  if(index === -1) return res.send('Libro no encontrado');
  const [removed] = books.splice(index,1);
  safeWrite(BOOKS_FILE, books);
  addHistory(req.session.user.id,'delete',removed.id,`Eliminó ${removed.title}`);
  res.redirect('/books');
});


app.get('/books/export/csv', ensureAuthenticated, (req,res)=>{
  const userId = req.session.user.id;
  const items = books.filter(b=>b.userId===userId);
  const header = ['id','title','author','year','era','genre','tags','note'].join(',');
  const rows = items.map(it=>{
    const tags = (it.tags||[]).join(';').replace(/"/g,'""');
    return [
      it.id,
      it.title,
      it.author,
      it.year,
      it.era,
      it.genre,
      `"${tags}"`,
      `"${(it.note||'').replace(/"/g,'""')}"`
    ].join(',');
  });
  const csv = [header, ...rows].join('\n');
  const filename = `library_${userId}_${Date.now()}.csv`;
  res.setHeader('Content-disposition', `attachment; filename=${filename}`);
  res.setHeader('Content-type', 'text/csv');
  res.send(csv);
});

app.get('/history', ensureAuthenticated, (req,res)=>{
  const userHistory = history.filter(h=>h.userId===req.session.user.id);
  res.render('history',{history:userHistory});
});

// PÁGINA PRINCIPAL
app.get('/books', ensureAuthenticated, (req,res)=>{
  res.render('books',{books:userBooks(req.session.user.id)});
});

app.get('/', (req,res)=> res.redirect('/login'));

/* -------------------- START -------------------- */
app.listen(PORT,()=>console.log(`Servidor escuchando en http://localhost:${PORT}`));
