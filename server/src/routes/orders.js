const express = require('express');
const Order = require('../models/Order');
const Service = require('../models/Service');
const upload = require('../middleware/upload');
const { protect, allowRoles } = require('../middleware/auth');
const EVENTS = require('../sockets/events');
const addWatermark = require('../middleware/watermark');
const router = express.Router();

const STAFF = ['artist', 'cashier', 'admin'];

// CREATE ORDER (customer ra) -> mo-fire og NEW_ORDER_PLACED
router.post(
  '/',
  protect,
  allowRoles('customer'),
  (req, res, next) =>
    upload.array('files', 5)(req, res, (err) => {
      if (err) return res.status(400).json({ message: err.message });
      next();
    }),
  async (req, res) => {
    try {
      const { serviceId, notes } = req.body;
      const quantity = Number(req.body.quantity) || 1;

      if (!serviceId) return res.status(400).json({ message: 'Pili og service' });
      if (quantity < 1) return res.status(400).json({ message: 'Quantity kinahanglan 1 pataas' });

      const service = await Service.findById(serviceId);
      if (!service || !service.isActive) {
        return res.status(404).json({ message: 'Service not found' });
      }

      const files = (req.files || []).map((f) => ({
        originalName: f.originalname,
        url: `/uploads/${f.filename}`,
      }));

      const needsQuote = service.requiresQuote;

      const order = await Order.create({
        customer: req.user._id,
        service: service._id,
        serviceName: service.name,
        serviceType: service.type,
        quantity,
        notes: notes || '',
        files,
        unitPrice: service.price,
        total: needsQuote ? null : service.price * quantity,
        quote: { status: needsQuote ? 'pending' : 'none' },
        status: 'Pending',
        statusLogs: [{ status: 'Pending', by: req.user._id, note: 'Order placed' }],
      });

      const populated = await order.populate('customer', 'name email');

      // ⚡ EVENT: i-sibya sa tanang staff nga naka-online
      req.app.get('io').to('staff').emit(EVENTS.NEW_ORDER_PLACED, populated);

      res.status(201).json(populated);
    } catch (err) {
      res.status(400).json({ message: err.message });
    }
  }
);

// AKONG MGA ORDER (customer)
router.get('/my', protect, async (req, res) => {
  try {
    const orders = await Order.find({ customer: req.user._id }).sort({ createdAt: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// TANANG ORDER / QUEUE (staff)
// Optional: /api/orders?status=Pending&type=design
router.get('/', protect, allowRoles(...STAFF), async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.type) filter.serviceType = req.query.type;
    const orders = await Order.find(filter)
      .populate('customer', 'name email')
      .sort({ createdAt: -1 });
    res.json(orders);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// DETALYE SA USA KA ORDER
router.get('/:id', protect, async (req, res) => {
  try {
    const order = await Order.findById(req.params.id)
      .populate('customer', 'name email')
      .populate('statusLogs.by', 'name role');
    if (!order) return res.status(404).json({ message: 'Order not found' });

    // customer makakita ra sa iyang kaugalingon
    if (req.user.role === 'customer' && order.customer._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }
    res.json(order);
  } catch (err) {
    res.status(400).json({ message: 'Invalid ID' });
  }
});

// ================= STATUS FLOW =================
// Unsa nga status ang pwede sunod, depende sa type sa service
const TRANSITIONS = {
  design: {
    Pending: ['Editing'],            // direct lang kung walay quote
    Editing: ['Draft Ready'],
    'Draft Ready': [],               // customer ang mo-decide (Step 6)
    Revision: ['Editing'],
    Printing: ['Ready for Pickup'],
    'Ready for Pickup': ['Completed'],
  },
  print: {
    Pending: ['Printing'],
    Printing: ['Ready for Pickup'],
    'Ready for Pickup': ['Completed'],
  },
};

// Kinsa ang pwede mo-set sa matag status
const ROLE_CAN_SET = {
  artist: ['Editing', 'Draft Ready'],
  cashier: ['Printing', 'Ready for Pickup', 'Completed'],
  admin: ['Editing', 'Draft Ready', 'Printing', 'Ready for Pickup', 'Completed'],
};

// I-sibya ang customer (iyang room) ug ang staff
const notify = (req, order, event) => {
  const io = req.app.get('io');
  const payload = {
    orderId: order._id,
    orderNumber: order.orderNumber,
    serviceName: order.serviceName,
    status: order.status,
    total: order.total,
    quote: order.quote,
    updatedAt: new Date(),
  };
  io.to(`user:${order.customer}`).emit(event, payload);
  io.to('staff').emit(event, payload);
};

// ARTIST: i-send ang quote (presyo) para sa design nga kinahanglan og quote
router.put('/:id/quote', protect, allowRoles('artist', 'admin'), async (req, res) => {
  try {
    const amount = Number(req.body.amount);
    if (!amount || amount <= 0) return res.status(400).json({ message: 'Butangi og husto nga presyo' });

    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    if (order.quote.status === 'none') {
      return res.status(400).json({ message: 'Dili kinahanglan og quote kini nga order' });
    }
    if (order.quote.status === 'accepted') {
      return res.status(400).json({ message: 'Na-accept na ang quote' });
    }

    order.quote.amount = amount;
    order.quote.note = req.body.note || '';
    order.quote.status = 'sent';
    order.status = 'Quoted';
    order.statusLogs.push({ status: 'Quoted', by: req.user._id, note: `Quote: ₱${amount}` });
    await order.save();

    const io = req.app.get('io');
    io.to(`user:${order.customer}`).emit(EVENTS.QUOTE_SENT, {
      orderId: order._id,
      orderNumber: order.orderNumber,
      amount,
      note: order.quote.note,
    });
    notify(req, order, EVENTS.ORDER_STATUS_UPDATED);

    res.json(order);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// CUSTOMER: i-accept o i-reject ang quote  { "accept": true }
router.put('/:id/quote/respond', protect, allowRoles('customer'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }
    if (order.quote.status !== 'sent') {
      return res.status(400).json({ message: 'Walay quote nga i-respond' });
    }

    if (req.body.accept) {
      order.quote.status = 'accepted';
      order.total = order.quote.amount;
      order.status = 'Editing';
      order.statusLogs.push({ status: 'Editing', by: req.user._id, note: 'Quote accepted' });
    } else {
      order.quote.status = 'rejected';
      order.status = 'Pending';
      order.statusLogs.push({ status: 'Pending', by: req.user._id, note: 'Quote rejected' });
    }
    await order.save();

    req.app.get('io').to('staff').emit(EVENTS.QUOTE_RESPONDED, {
      orderId: order._id,
      orderNumber: order.orderNumber,
      accepted: !!req.body.accept,
    });
    notify(req, order, EVENTS.ORDER_STATUS_UPDATED);

    res.json(order);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// STAFF: usbon ang status  { "status": "Editing", "note": "optional" }
router.put('/:id/status', protect, allowRoles(...STAFF), async (req, res) => {
  try {
    const { status, note } = req.body;
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const allowedNext = (TRANSITIONS[order.serviceType] || {})[order.status] || [];
    if (!allowedNext.includes(status)) {
      return res.status(400).json({ message: `Dili pwede ang ${order.status} → ${status}` });
    }
    if (!ROLE_CAN_SET[req.user.role].includes(status)) {
      return res.status(403).json({ message: `Ang ${req.user.role} dili pwede mo-set og "${status}"` });
    }
    if (order.status === 'Pending' && status === 'Editing' && order.quote.status !== 'none') {
      return res.status(400).json({ message: 'Kinahanglan ma-accept una sa customer ang quote' });
    }

    order.status = status;
    order.statusLogs.push({ status, by: req.user._id, note: note || '' });
    await order.save();

    notify(req, order, EVENTS.ORDER_STATUS_UPDATED);
    if (status === 'Ready for Pickup') {
      notify(req, order, EVENTS.ORDER_READY_FOR_PICKUP);
    }

    res.json(order);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// CUSTOMER: i-cancel (Pending o Quoted ra)
router.put('/:id/cancel', protect, allowRoles('customer'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }
    if (!['Pending', 'Quoted'].includes(order.status)) {
      return res.status(400).json({ message: 'Dili na pwede i-cancel, gisugdan na ang trabaho' });
    }

    order.status = 'Cancelled';
    order.statusLogs.push({ status: 'Cancelled', by: req.user._id, note: 'Gi-cancel sa customer' });
    await order.save();

    req.app.get('io').to('staff').emit(EVENTS.ORDER_CANCELLED, {
      orderId: order._id,
      orderNumber: order.orderNumber,
    });
    res.json(order);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// ARTIST: i-upload ang draft (naay watermark)
router.post(
  '/:id/draft',
  protect,
  allowRoles('artist', 'admin'),
  (req, res, next) =>
    upload.single('draft')(req, res, (err) => {
      if (err) return res.status(400).json({ message: err.message });
      next();
    }),
  async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ message: 'Pili og hulagway' });
      if (!/image\/(jpeg|png|webp)/.test(req.file.mimetype)) {
        return res.status(400).json({ message: 'Image (jpg/png/webp) ra para sa draft' });
      }

      const order = await Order.findById(req.params.id);
      if (!order) return res.status(404).json({ message: 'Order not found' });
      if (order.serviceType !== 'design') {
        return res.status(400).json({ message: 'Design orders ra ang naay draft' });
      }
      if (!['Editing', 'Draft Ready', 'Revision'].includes(order.status)) {
        return res.status(400).json({ message: `Dili pwede mo-upload og draft sa status nga ${order.status}` });
      }

      const wmName = await addWatermark(req.file.filename);

      order.drafts.push({
        url: `/uploads/${wmName}`,
        originalUrl: `/uploads/${req.file.filename}`,
        note: req.body.note || '',
        version: order.drafts.length + 1,
      });
      order.status = 'Draft Ready';
      order.statusLogs.push({
        status: 'Draft Ready',
        by: req.user._id,
        note: `Draft v${order.drafts.length}`,
      });
      await order.save();

      const latest = order.drafts[order.drafts.length - 1];
      const io = req.app.get('io');
      io.to(`user:${order.customer}`).emit(EVENTS.DRAFT_READY_FOR_APPROVAL, {
        orderId: order._id,
        orderNumber: order.orderNumber,
        draft: { url: latest.url, note: latest.note, version: latest.version },
      });
      notify(req, order, EVENTS.ORDER_STATUS_UPDATED);

      res.json(order);
    } catch (err) {
      res.status(400).json({ message: err.message });
    }
  }
);

// CUSTOMER: i-approve ang draft
router.put('/:id/draft/approve', protect, allowRoles('customer'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }
    if (order.status !== 'Draft Ready') {
      return res.status(400).json({ message: 'Walay draft nga i-approve' });
    }

    order.status = 'Printing';
    order.statusLogs.push({ status: 'Printing', by: req.user._id, note: 'Draft approved' });
    await order.save();

    req.app.get('io').to('staff').emit(EVENTS.DRAFT_APPROVED, {
      orderId: order._id,
      orderNumber: order.orderNumber,
    });
    notify(req, order, EVENTS.ORDER_STATUS_UPDATED);
    res.json(order);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// CUSTOMER: mohangyo og revision  { "comment": "usba ang kolor" }
router.put('/:id/draft/revise', protect, allowRoles('customer'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (order.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }
    if (order.status !== 'Draft Ready') {
      return res.status(400).json({ message: 'Walay draft nga i-revise' });
    }
    if (order.revisionCount >= order.maxRevisions) {
      return res.status(400).json({ message: `Naabot na ang limit (${order.maxRevisions} ka revisions)` });
    }
    if (!req.body.comment || !req.body.comment.trim()) {
      return res.status(400).json({ message: 'Isulat kung unsay usbon' });
    }

    order.revisionCount += 1;
    order.status = 'Revision';
    order.statusLogs.push({
      status: 'Revision',
      by: req.user._id,
      note: req.body.comment.trim(),
    });
    await order.save();

    req.app.get('io').to('staff').emit(EVENTS.REVISION_REQUESTED, {
      orderId: order._id,
      orderNumber: order.orderNumber,
      comment: req.body.comment.trim(),
      revisionCount: order.revisionCount,
    });
    notify(req, order, EVENTS.ORDER_STATUS_UPDATED);
    res.json(order);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;