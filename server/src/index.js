require('dotenv').config();
const path = require('path');
const express = require('express');
const http = require('http');
const cors = require('cors');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');
const User = require('./models/User');

const app = express();
app.use(cors());
app.use(express.json());

// para makita sa app ang mga na-upload nga hulagway
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/services', require('./routes/services'));
app.use('/api/orders', require('./routes/orders'));

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.set('io', io);

// Socket login: kinahanglan naay valid nga token
io.use(async (socket, next) => {
  try {
    const decoded = jwt.verify(socket.handshake.auth.token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    if (!user) return next(new Error('User not found'));
    socket.user = user;
    next();
  } catch (err) {
    next(new Error('Unauthorized'));
  }
});

io.on('connection', (socket) => {
  const { _id, role, name } = socket.user;

  socket.join(`user:${_id}`); // private room sa matag user
  if (['artist', 'cashier', 'admin'].includes(role)) socket.join('staff');

  console.log(`Connected: ${name} (${role})`);
  socket.on('disconnect', () => console.log(`Disconnected: ${name}`));
});

app.get('/', (req, res) => res.send('Print & Design Shop API running'));

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log('MongoDB connected');
    server.listen(process.env.PORT, () =>
      console.log(`Server on port ${process.env.PORT}`)
    );
  })
  .catch((err) => console.error(err));