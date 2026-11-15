const mongoose = require('mongoose');

const STATUSES = [
  'Pending',
  'Quoted',
  'Editing',
  'Draft Ready',
  'Revision',
  'Printing',
  'Ready for Pickup',
  'Completed',
  'Cancelled',
];

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, unique: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },

    // snapshot, para dili mausab ang old orders kung usbon ang service
    serviceName: String,
    serviceType: { type: String, enum: ['design', 'print'] },

    quantity: { type: Number, default: 1, min: 1 },
    notes: { type: String, default: '' },
    files: [{ originalName: String, url: String }],

        drafts: [
      {
        url: String,            // may watermark (makita sa customer)
        originalUrl: String,    // walay watermark (staff ra)
        note: String,
        version: Number,
        at: { type: Date, default: Date.now },
      },
    ],
    
    unitPrice: Number,
    total: { type: Number, default: null }, // null = naghulat pa og quote

    quote: {
      status: {
        type: String,
        enum: ['none', 'pending', 'sent', 'accepted', 'rejected'],
        default: 'none',
      },
      amount: Number,
      note: String,
    },

    status: { type: String, enum: STATUSES, default: 'Pending' },
    statusLogs: [
      {
        status: String,
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        note: String,
        at: { type: Date, default: Date.now },
      },
    ],

    revisionCount: { type: Number, default: 0 },
    maxRevisions: { type: Number, default: 3 },
    paymentStatus: { type: String, enum: ['unpaid', 'paid'], default: 'unpaid' },
  },
  { timestamps: true }
);

// Auto order number: PD-2026-0001
orderSchema.pre('validate', async function () {
  if (this.isNew && !this.orderNumber) {
    const count = await this.constructor.countDocuments();
    const year = new Date().getFullYear();
    this.orderNumber = `PD-${year}-${String(count + 1).padStart(4, '0')}`;
  }
});

module.exports = mongoose.model('Order', orderSchema);
module.exports.STATUSES = STATUSES;