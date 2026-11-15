const mongoose = require('mongoose');

const serviceSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    type: { type: String, enum: ['design', 'print'], required: true },
    description: { type: String, default: '' },
    // design = "starting price" (final price i-quote sa artist)
    // print  = fixed price kada unit
    price: { type: Number, required: true, min: 0 },
    unit: { type: String, default: 'piece' }, // piece, page, sq ft, project
    requiresQuote: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Service', serviceSchema);