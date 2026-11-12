# Supabase Google OAuth Setup Guide

This guide will help you set up Supabase for Google Login with username storage.

## Step 1: Create a Supabase Project

1. Go to [https://supabase.com](https://supabase.com)
2. Sign up or log in
3. Click "New Project"
4. Enter project details:
   - Name: `grandmaster-digital-hub`
   - Database Password: (generate a strong password)
   - Region: Choose the closest region to your users
5. Click "Create new project"
6. Wait for the project to be ready (2-3 minutes)

## Step 2: Get Supabase Credentials

1. In your Supabase dashboard, go to **Project Settings** → **API**
2. Copy the following values:
   - **Project URL** (this is your `VITE_SUPABASE_URL`)
   - **anon public** key (this is your `VITE_SUPABASE_ANON_KEY`)

## Step 3: Update Environment Variables

Add these to your `.env` file:

```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key-here
```

## Step 4: Enable Google OAuth

1. In Supabase dashboard, go to **Authentication** → **Providers**
2. Click on **Google**
3. Toggle "Enable Google provider" to ON
4. Click "Save"
5. You'll see:
   - **Client ID** and **Client Secret** fields
   - A link to configure Google Cloud Console

## Step 5: Configure Google Cloud Console

1. Click the link provided in Supabase to open Google Cloud Console
2. Create a new OAuth 2.0 client ID:
   - Application type: Web application
   - Name: Grandmaster Digital Hub
   - Authorized redirect URIs:
     - `http://localhost:5173/auth/callback` (for local dev)
     - `https://your-domain.com/auth/callback` (for production)
3. Copy the **Client ID** and **Client Secret** back to Supabase
4. Click "Save" in Supabase

## Step 6: Run Database Schema

1. In Supabase dashboard, go to **SQL Editor**
2. Click "New Query"
3. Copy the contents of `supabase-schema.sql` from this project
4. Paste it into the SQL Editor
5. Click "Run" to execute the schema

This will create:
- `user_profiles` table to store usernames
- Row Level Security policies
- Triggers for automatic profile creation
- Indexes for performance

## Step 7: Test the Flow

1. Start your dev server: `npm run dev`
2. Navigate to `http://localhost:5173/login`
3. Click "Continue with Google"
4. Sign in with your Google account
5. You should be redirected to `/setup-username`
6. Enter a username (e.g., `john_doe`)
7. Click "Save Username"
8. You should be redirected to `/dashboard` (which redirects to the main app)

## Flow Summary

```
/login → Google OAuth → /setup-username → Save username → /dashboard → Main App
```

## What Gets Saved

1. **Supabase Auth**: User authentication session (JWT token in HttpOnly cookie)
2. **Supabase Database**: Username in `user_profiles` table
3. **localStorage**: Username as `grandmaster_username` key

## Accessing the Username

In your app, you can access the username:

```javascript
const username = localStorage.getItem('grandmaster_username');
```

Or from Supabase:

```javascript
import { supabase } from './lib/supabase';

const { data: { user } } = await supabase.auth.getUser();
const { data: profile } = await supabase
  .from('user_profiles')
  .select('username')
  .eq('user_id', user.id)
  .single();
console.log(profile.username);
```

## Troubleshooting

### Google OAuth redirect error
- Make sure your redirect URIs in Google Cloud Console match your local/dev URLs
- For local dev: `http://localhost:5173/auth/callback`
- For production: `https://your-domain.com/auth/callback`

### Database schema error
- Make sure you ran the SQL schema in Supabase SQL Editor
- Check that the `user_profiles` table exists in Table Editor

### Username not saving
- Check browser console for errors
- Verify Supabase credentials in `.env`
- Check that Row Level Security policies are correct

### Session not persisting
- Supabase handles sessions automatically with HttpOnly cookies
- Make sure you're not clearing cookies in your app
