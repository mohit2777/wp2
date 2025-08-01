require('dotenv').config();
const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');
const session = require('express-session');
const bodyParser = require('body-parser');
const bcrypt = require('bcryptjs');
const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode');
const axios = require('axios');
const { createClient } = require('@supabase/supabase-js');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static('public'));
app.use(session({
  secret: process.env.SESSION_SECRET || 'your-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: process.env.NODE_ENV === 'production' }
}));

// Supabase client
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

// Store active WhatsApp clients
const whatsappClients = new Map();
const qrCodes = new Map();

// Authentication middleware
const requireAuth = (req, res, next) => {
  if (req.session.authenticated) {
    return next();
  }
  res.status(401).json({ error: 'Authentication required' });
};

// Login endpoint
app.post('/api/login', async (req, res) => {
  const { password } = req.body;
  const correctPassword = process.env.DASHBOARD_PASSWORD;
  
  if (!correctPassword) {
    return res.status(500).json({ error: 'Dashboard password not configured' });
  }
  
  if (password === correctPassword) {
    req.session.authenticated = true;
    res.json({ success: true });
  } else {
    res.status(401).json({ error: 'Invalid password' });
  }
});

// Logout endpoint
app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

// Check authentication status
app.get('/api/auth-status', (req, res) => {
  res.json({ authenticated: !!req.session.authenticated });
});

// Get all accounts
app.get('/api/accounts', requireAuth, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('whatsapp_accounts')
      .select('*')
      .order('created_at', { ascending: false });
    
    if (error) throw error;
    
    // Add connection status
    const accountsWithStatus = data.map(account => ({
      ...account,
      isConnected: whatsappClients.has(account.id)
    }));
    
    res.json(accountsWithStatus);
  } catch (error) {
    console.error('Error fetching accounts:', error);
    res.status(500).json({ error: 'Failed to fetch accounts' });
  }
});

// Create new account
app.post('/api/accounts', requireAuth, async (req, res) => {
  try {
    const { name, webhook_url } = req.body;
    
    const { data, error } = await supabase
      .from('whatsapp_accounts')
      .insert([
        { name, webhook_url, status: 'pending' }
      ])
      .select()
      .single();
    
    if (error) throw error;
    
    // Generate QR code for the new account
    const qrData = `account_${data.id}`;
    const qrCodeDataUrl = await qrcode.toDataURL(qrData);
    qrCodes.set(data.id, qrCodeDataUrl);
    
    res.json({ 
      success: true, 
      account: data, 
      qrCode: qrCodeDataUrl 
    });
  } catch (error) {
    console.error('Error creating account:', error);
    res.status(500).json({ error: 'Failed to create account' });
  }
});

// Delete account
app.delete('/api/accounts/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    
    // Disconnect WhatsApp client if active
    if (whatsappClients.has(id)) {
      const client = whatsappClients.get(id);
      await client.destroy();
      whatsappClients.delete(id);
    }
    
    const { error } = await supabase
      .from('whatsapp_accounts')
      .delete()
      .eq('id', id);
    
    if (error) throw error;
    
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting account:', error);
    res.status(500).json({ error: 'Failed to delete account' });
  }
});

// Update account
app.put('/api/accounts/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, webhook_url } = req.body;
    
    const { data, error } = await supabase
      .from('whatsapp_accounts')
      .update({ name, webhook_url })
      .eq('id', id)
      .select()
      .single();
    
    if (error) throw error;
    
    res.json({ success: true, account: data });
  } catch (error) {
    console.error('Error updating account:', error);
    res.status(500).json({ error: 'Failed to update account' });
  }
});

// Initialize WhatsApp client
async function initializeWhatsAppClient(accountId, accountName) {
  try {
    const client = new Client({
      authStrategy: new LocalAuth({ clientId: `account_${accountId}` }),
      puppeteer: {
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu'
        ],
        headless: true,
        executablePath: process.env.CHROME_PATH || undefined
      }
    });

    client.on('qr', async (qr) => {
      try {
        const qrCodeDataUrl = await qrcode.toDataURL(qr);
        qrCodes.set(accountId, qrCodeDataUrl);
        io.emit('qr-update', { accountId, qrCode: qrCodeDataUrl });
      } catch (error) {
        console.error('Error generating QR code:', error);
      }
    });

    client.on('ready', async () => {
      console.log(`WhatsApp client ready for account: ${accountName}`);
      
      // Update account status in database
      await supabase
        .from('whatsapp_accounts')
        .update({ status: 'connected' })
        .eq('id', accountId);
      
      io.emit('client-ready', { accountId });
      qrCodes.delete(accountId);
    });

    client.on('authenticated', () => {
      console.log(`WhatsApp client authenticated for account: ${accountName}`);
    });

    client.on('auth_failure', async (msg) => {
      console.error(`WhatsApp authentication failed for account ${accountName}:`, msg);
      
      await supabase
        .from('whatsapp_accounts')
        .update({ status: 'failed' })
        .eq('id', accountId);
      
      whatsappClients.delete(accountId);
      io.emit('auth-failure', { accountId });
    });

    client.on('disconnected', async (reason) => {
      console.log(`WhatsApp client disconnected for account ${accountName}:`, reason);
      
      await supabase
        .from('whatsapp_accounts')
        .update({ status: 'disconnected' })
        .eq('id', accountId);
      
      whatsappClients.delete(accountId);
      io.emit('client-disconnected', { accountId });
    });

    client.on('message', async (message) => {
      try {
        console.log(`New message received for account ${accountName}:`, message.body);
        
        // Get account details
        const { data: account } = await supabase
          .from('whatsapp_accounts')
          .select('*')
          .eq('id', accountId)
          .single();
        
        if (!account || !account.webhook_url) {
          console.error('No webhook URL configured for account:', accountId);
          return;
        }
        
        // Send message to n8n webhook
        const webhookData = {
          accountId,
          accountName,
          message: {
            from: message.from,
            body: message.body,
            timestamp: message.timestamp,
            type: message.type,
            id: message.id._serialized
          }
        };
        
        const response = await axios.post(account.webhook_url, webhookData, {
          timeout: 10000,
          headers: {
            'Content-Type': 'application/json'
          }
        });
        
        console.log(`Message sent to n8n webhook for account ${accountName}`);
        
      } catch (error) {
        console.error(`Error processing message for account ${accountName}:`, error);
      }
    });

    await client.initialize();
    whatsappClients.set(accountId, client);
    
  } catch (error) {
    console.error(`Error initializing WhatsApp client for account ${accountName}:`, error);
    
    // If it's a browser error, provide helpful message
    if (error.message.includes('Could not find expected browser')) {
      console.error('Browser not found. Please install Chrome or set CHROME_PATH environment variable.');
      console.error('For Windows, you can install Chrome from: https://www.google.com/chrome/');
    }
    
    await supabase
      .from('whatsapp_accounts')
      .update({ status: 'error' })
      .eq('id', accountId);
  }
}

// Endpoint to receive replies from n8n
app.post('/api/webhook/reply', async (req, res) => {
  try {
    const { accountId, to, message } = req.body;
    
    if (!accountId || !to || !message) {
      return res.status(400).json({ error: 'Missing required parameters' });
    }
    
    const client = whatsappClients.get(accountId);
    if (!client) {
      return res.status(404).json({ error: 'WhatsApp client not found for account' });
    }
    
    await client.sendMessage(to, message);
    console.log(`Reply sent for account ${accountId} to ${to}`);
    
    res.json({ success: true });
  } catch (error) {
    console.error('Error sending reply:', error);
    res.status(500).json({ error: 'Failed to send reply' });
  }
});

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log('Client connected');
  
  socket.on('disconnect', () => {
    console.log('Client disconnected');
  });
  
  socket.on('initialize-account', async (accountId) => {
    try {
      const { data: account } = await supabase
        .from('whatsapp_accounts')
        .select('*')
        .eq('id', accountId)
        .single();
      
      if (account && !whatsappClients.has(accountId)) {
        await initializeWhatsAppClient(accountId, account.name);
      }
    } catch (error) {
      console.error('Error initializing account:', error);
    }
  });
});

// Initialize existing accounts on startup
async function initializeExistingAccounts() {
  try {
    const { data: accounts } = await supabase
      .from('whatsapp_accounts')
      .select('*')
      .eq('status', 'connected');
    
    if (accounts) {
      for (const account of accounts) {
        await initializeWhatsAppClient(account.id, account.name);
      }
    }
  } catch (error) {
    console.error('Error initializing existing accounts:', error);
  }
}

// Serve the main application
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  initializeExistingAccounts();
}); 