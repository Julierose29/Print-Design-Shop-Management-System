require('dotenv').config();
const mongoose = require('mongoose');
const Service = require('./models/Service');

const services = [
  // ===== DESIGN (naay quote + draft approval) =====
  { name: 'Photo Restoration', type: 'design', price: 150, unit: 'project', requiresQuote: true,
    description: 'Ayuhon ang daan o nadaot nga hulagway' },
  { name: 'Background Removal', type: 'design', price: 50, unit: 'photo', requiresQuote: false,
    description: 'Tangtangon ang background sa hulagway' },
  { name: 'Tarpaulin Layout', type: 'design', price: 200, unit: 'project', requiresQuote: true,
    description: 'Layout design para sa tarpaulin' },
  { name: 'Logo Design', type: 'design', price: 500, unit: 'project', requiresQuote: true,
    description: 'Custom logo para sa imong negosyo' },
  { name: 'Invitation Cards', type: 'design', price: 250, unit: 'project', requiresQuote: true,
    description: 'Design sa imbitasyon (kasal, birthday, etc.)' },

  // ===== PRINT (fixed price, direct) =====
  { name: 'Document Printing', type: 'print', price: 3, unit: 'page', requiresQuote: false,
    description: 'Black & white / colored nga dokumento' },
  { name: 'Rush ID', type: 'print', price: 100, unit: 'set', requiresQuote: false,
    description: 'ID picture, human sa pila ka minuto' },
  { name: 'Photo Print', type: 'print', price: 15, unit: 'piece', requiresQuote: false,
    description: 'Print sa hulagway' },
  { name: 'Mug Printing', type: 'print', price: 180, unit: 'piece', requiresQuote: false,
    description: 'Custom mug' },
  { name: 'Shirt Printing', type: 'print', price: 250, unit: 'piece', requiresQuote: false,
    description: 'Custom t-shirt' },
];

(async () => {
  await mongoose.connect(process.env.MONGO_URI);
  for (const s of services) {
    const exists = await Service.findOne({ name: s.name });
    if (!exists) {
      await Service.create(s);
      console.log('Created:', s.name);
    } else {
      console.log('Skipped (exists):', s.name);
    }
  }
  await mongoose.disconnect();
  process.exit(0);
})();