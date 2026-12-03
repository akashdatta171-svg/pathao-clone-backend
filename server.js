const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const PORT = process.env.PORT || 3000;
const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_KEY = process.env.SUPABASE_KEY || '';
const STORE_ID = process.env.STORE_ID || 'patha6b1100012104d';
const STORE_PASSWD = process.env.STORE_PASSWD || '';
const BASE_URL = (process.env.BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, '');

const SSLCOMMERZ_API = 'https://sandbox.sslcommerz.com/gwprocess/v4/api.php';

app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'Pathao Clone Backend API',
    supabaseConfigured: Boolean(SUPABASE_URL && SUPABASE_KEY),
    sslcommerzConfigured: Boolean(STORE_ID && STORE_PASSWD)
  });
});

// 1. Get active rides from Supabase
app.get('/api/rides', async (req, res) => {
  try {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/rides?order=id.desc&limit=20`,
      {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`
        }
      }
    );
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Create a new ride in Supabase
app.post('/api/rides', async (req, res) => {
  const { pickup, dropoff, vehicle, fare } = req.body;
  if (!pickup || !dropoff || !vehicle || !fare) {
    return res.status(400).json({ error: 'pickup, dropoff, vehicle, and fare are required' });
  }
  try {
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rides`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      },
      body: JSON.stringify({ pickup, dropoff, vehicle, fare, status: 'searching' })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json(data);
    res.status(201).json(data[0] || data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Initiate SSLCommerz Sandbox Payment
app.post('/api/pay', async (req, res) => {
  const { rideId, amount, customerName, customerPhone } = req.body;
  if (!STORE_PASSWD) {
    return res.status(500).json({ error: 'STORE_PASSWD is not configured in environment variables' });
  }

  const tranId = `RIDE_${rideId || Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const params = new URLSearchParams({
    store_id: STORE_ID,
    store_passwd: STORE_PASSWD,
    total_amount: String(amount || 100),
    currency: 'BDT',
    tran_id: tranId,
    success_url: `${BASE_URL}/api/payment/success?rideId=${rideId || ''}`,
    fail_url: `${BASE_URL}/api/payment/fail`,
    cancel_url: `${BASE_URL}/api/payment/cancel`,
    ipn_url: `${BASE_URL}/api/payment/ipn`,
    shipping_method: 'NO',
    product_name: 'Pathao Clone Ride Fare',
    product_category: 'Ride Sharing',
    product_profile: 'general',
    cus_name: customerName || 'Passenger',
    cus_email: 'passenger@example.com',
    cus_add1: 'Chattogram',
    cus_city: 'Chattogram',
    cus_country: 'Bangladesh',
    cus_phone: customerPhone || '01700000000'
  });

  try {
    const response = await fetch(SSLCOMMERZ_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString()
    });
    const data = await response.json();
    if (data.status !== 'SUCCESS' || !data.GatewayPageURL) {
      return res.status(400).json({ error: 'SSLCommerz session failed', details: data });
    }
    res.json({ gatewayUrl: data.GatewayPageURL, tranId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 4. SSLCommerz Callbacks
app.post('/api/payment/success', async (req, res) => {
  const rideId = req.query.rideId;
  if (rideId && SUPABASE_URL && SUPABASE_KEY) {
    try {
      await fetch(`${SUPABASE_URL}/rest/v1/rides?id=eq.${rideId}`, {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ status: 'paid' })
      });
    } catch (err) {
      console.error('Supabase update error:', err.message);
    }
  }
  res.send('<h2>Payment Successful!</h2><p>Your ride fare has been paid (Sandbox).</p>');
});

app.post('/api/payment/fail', (req, res) => {
  res.send('<h2>Payment Failed</h2><p>Please try again.</p>');
});

app.post('/api/payment/cancel', (req, res) => {
  res.send('<h2>Payment Cancelled</h2><p>You cancelled the payment.</p>');
});

app.post('/api/payment/ipn', (req, res) => {
  console.log('IPN Received:', req.body.tran_id, req.body.status);
  res.status(200).send('IPN OK');
});

app.listen(PORT, () => {
  console.log(`Pathao Clone Backend running on port ${PORT}`);
});