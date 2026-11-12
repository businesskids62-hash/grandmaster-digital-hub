import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { User, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useLanguage } from '../hooks/useLanguage';

export default function SetupUsername() {
  const { t } = useLanguage();
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [checking, setChecking] = useState(false);
  const [isAvailable, setIsAvailable] = useState(null);

  useEffect(() => {
    // Check if user is authenticated
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        window.location.href = '/login';
        return;
      }

      // Check if user already has username
      const { data: profile } = await supabase
        .from('user_profiles')
        .select('username')
        .eq('user_id', session.user.id)
        .single();

      if (profile?.username) {
        // Save to localStorage
        localStorage.setItem('grandmaster_username', profile.username);
        window.location.href = '/dashboard';
      }
    };
    checkAuth();
  }, []);

  // Validate username
  const validateUsername = (value) => {
    if (!value) return 'Username is required';
    if (value.length < 3) return 'Username must be at least 3 characters';
    if (value.length > 20) return 'Username must be less than 20 characters';
    if (!/^[a-zA-Z0-9_]+$/.test(value)) return 'Username can only contain letters, numbers, and underscores';
    if (!/^[a-zA-Z]/.test(value)) return 'Username must start with a letter';
    return '';
  };

  // Check username availability
  const checkAvailability = async (value) => {
    const validationError = validateUsername(value);
    if (validationError) {
      setIsAvailable(false);
      return;
    }

    setChecking(true);
    try {
      const { data, error } = await supabase
        .from('user_profiles')
        .select('username')
        .eq('username', value)
        .single();

      if (error && error.code !== 'PGRST116') {
        // PGRST116 means no rows returned (username is available)
        setIsAvailable(false);
      } else {
        setIsAvailable(!data);
      }
    } catch (err) {
      setIsAvailable(false);
    } finally {
      setChecking(false);
    }
  };

  const handleUsernameChange = (e) => {
    const value = e.target.value.toLowerCase();
    setUsername(value);
    setError('');
    setIsAvailable(null);

    if (value.length >= 3) {
      const debounceTimer = setTimeout(() => {
        checkAvailability(value);
      }, 500);
      return () => clearTimeout(debounceTimer);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const validationError = validateUsername(username);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!isAvailable) {
      setError('Username is already taken');
      return;
    }

    setLoading(true);

    try {
      // Get current user
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        throw new Error('Not authenticated');
      }

      // Save username to Supabase
      const { error: updateError } = await supabase
        .from('user_profiles')
        .upsert({
          user_id: session.user.id,
          username: username,
        });

      if (updateError) throw updateError;

      // Save to localStorage
      localStorage.setItem('grandmaster_username', username);

      setSuccess(true);

      // Redirect to dashboard after short delay
      setTimeout(() => {
        window.location.href = '/dashboard';
      }, 1500);

    } catch (err) {
      setError(err.message || 'Failed to save username. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-navy-900 via-brand-navy-800 to-brand-navy-900 px-4">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-md"
      >
        <div className="bg-white dark:bg-brand-navy-800 rounded-3xl shadow-2xl p-8 sm:p-10 border border-slate-200 dark:border-brand-navy-700">
          {/* Header */}
          <div className="text-center mb-8">
            <div className="w-16 h-16 rounded-2xl bg-brand-gold-500/10 text-brand-gold-500 flex items-center justify-center mx-auto mb-4">
              <User className="w-8 h-8" />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white mb-2">
              Set Your Username
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Choose a unique username for your account
            </p>
          </div>

          {/* Success State */}
          {success ? (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="text-center py-8"
            >
              <div className="w-20 h-20 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto mb-4">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
                Username Saved!
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Redirecting to dashboard...
              </p>
            </motion.div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              {/* Username Input */}
              <div>
                <label htmlFor="username" className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">
                  Username
                </label>
                <div className="relative">
                  <input
                    id="username"
                    type="text"
                    value={username}
                    onChange={handleUsernameChange}
                    placeholder="Enter username"
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-brand-navy-700 border-2 border-slate-200 dark:border-brand-navy-600 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-brand-gold-500 focus:outline-none transition-colors"
                    disabled={loading}
                  />
                  {checking && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                    </div>
                  )}
                  {isAvailable === true && !checking && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    </div>
                  )}
                  {isAvailable === false && !checking && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <AlertCircle className="w-5 h-5 text-red-500" />
                    </div>
                  )}
                </div>

                {/* Validation Messages */}
                {username.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {username.length < 3 && 'Must be at least 3 characters'}
                      {username.length >= 3 && username.length <= 20 && !/^[a-zA-Z0-9_]+$/.test(username) && 'Only letters, numbers, and underscores'}
                      {username.length >= 3 && !/^[a-zA-Z]/.test(username) && 'Must start with a letter'}
                    </p>
                    {isAvailable === true && (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400">Username is available!</p>
                    )}
                    {isAvailable === false && (
                      <p className="text-xs text-red-600 dark:text-red-400">Username is already taken</p>
                    )}
                  </div>
                )}
              </div>

              {/* Error Message */}
              {error && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-sm"
                >
                  {error}
                </motion.div>
              )}

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading || !isAvailable || username.length < 3}
                className="w-full flex items-center justify-center gap-2 px-6 py-4 rounded-xl bg-gradient-to-r from-brand-gold-500 via-brand-gold-400 to-amber-500 hover:from-brand-gold-400 hover:to-amber-400 text-brand-navy-900 font-bold transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-lg hover:shadow-brand-gold-500/25"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-5 h-5" />
                    <span>Save Username</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* Rules */}
          {!success && (
            <div className="mt-6 p-4 rounded-xl bg-slate-50 dark:bg-brand-navy-700/50 border border-slate-200 dark:border-brand-navy-600">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">Username Rules:</h3>
              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <li>• 3-20 characters long</li>
                <li>• Start with a letter</li>
                <li>• Only letters, numbers, and underscores</li>
                <li>• No spaces or special characters</li>
              </ul>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  );
}
