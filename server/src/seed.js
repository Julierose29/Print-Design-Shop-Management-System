require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');

const users = [
  { name: 'Admin', email: 'admin@test.com', password: 'admin123', role: 'admin' },
  { name: 'Graphic Artist', email: 'artist@test.com', password: 'artist123', role: 'artist' },
  { name: 'Cashier', email: 'cashier@test.com', password: 'cashier123', role: 'cashier' },
  { name: 'Test Customer', email: 'customer@test.com', password: 'customer123', role: 'customer' },
];

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  for (const u of users) {
    const exists = await User.findOne({ email: u.email });
    if (!exists) {
      await User.create(u);
      console.log('Created:', u.email);
    } else {
      console.log('Skipped (exists):', u.email);
    }
  }
  await mongoose.disconnect();
  process.exit(0);
})();