#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

console.log('🚀 WhatsApp-n8n Bridge Setup\n');

// Check if .env exists
const envPath = path.join(__dirname, '.env');
const envExists = fs.existsSync(envPath);

if (envExists) {
  console.log('✅ .env file already exists');
} else {
  console.log('📝 Creating .env file...');
  
  const envContent = `# Dashboard Password (required)
DASHBOARD_PASSWORD=your_secure_password_here

# Supabase Configuration (required)
SUPABASE_URL=your_supabase_project_url
SUPABASE_ANON_KEY=your_supabase_anon_key

# Server Configuration
PORT=3000
NODE_ENV=development

# Session Secret
SESSION_SECRET=your_session_secret_here
`;

  fs.writeFileSync(envPath, envContent);
  console.log('✅ .env file created');
}

console.log('\n📋 Setup Instructions:');
console.log('1. Edit the .env file with your configuration');
console.log('2. Create a Supabase project and get your credentials');
console.log('3. Create the whatsapp_accounts table in Supabase:');
console.log('\nSQL for Supabase table:');
console.log(`
CREATE TABLE whatsapp_accounts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  webhook_url TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
`);

console.log('\n🔧 Next Steps:');
console.log('1. Run: npm install');
console.log('2. Configure your .env file');
console.log('3. Run: npm start');
console.log('4. Access the application at http://localhost:3000');

console.log('\n📚 For detailed instructions, see README.md');

rl.close(); 