const { io } = require('socket.io-client');

(async () => {
  const res = await fetch('http://localhost:5000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'artist@test.com', password: 'artist123' }),
  });
  const { token } = await res.json();
  const socket = io('http://localhost:5000', { auth: { token } });

  socket.on('connect', () => console.log('✅ STAFF listener connected'));
  socket.on('connect_error', (e) => console.log('❌', e.message));

  socket.on('NEW_ORDER_PLACED', (o) => console.log('🔔 BAG-ONG ORDER:', o.orderNumber, '|', o.serviceName));
  socket.on('QUOTE_RESPONDED', (d) => console.log('💬 Quote', d.accepted ? 'GI-ACCEPT' : 'GI-REJECT', 'sa', d.orderNumber));
  socket.on('ORDER_STATUS_UPDATED', (d) => console.log('🔄 Status:', d.orderNumber, '→', d.status));
  socket.on('ORDER_CANCELLED', (d) => console.log('❌ Gi-cancel:', d.orderNumber));
})();