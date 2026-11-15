const { io } = require('socket.io-client');

(async () => {
  const res = await fetch('http://localhost:5000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'customer@test.com', password: 'customer123' }),
  });
  const { token } = await res.json();
  const socket = io('http://localhost:5000', { auth: { token } });

  socket.on('connect', () => console.log('📱 CUSTOMER listener connected'));
  socket.on('connect_error', (e) => console.log('❌', e.message));

  socket.on('QUOTE_SENT', (d) => console.log('💰 QUOTE gikan sa artist:', d.orderNumber, '₱' + d.amount));
  socket.on('ORDER_STATUS_UPDATED', (d) => console.log('📲 Status sa imong order:', d.orderNumber, '→', d.status));
  socket.on('ORDER_READY_FOR_PICKUP', (d) => console.log('🎉 READY NA! Kuhaa na ang', d.orderNumber));
})();