import React, { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Loader2 } from 'lucide-react';

export default function Dashboard() {
  useEffect(() => {
    // Redirect to main app (which is the dashboard)
    window.location.href = '/';
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-brand-navy-900 via-brand-navy-800 to-brand-navy-900">
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="text-center"
      >
        <Loader2 className="w-12 h-12 animate-spin text-brand-gold-500 mx-auto mb-4" />
        <p className="text-slate-300">Loading dashboard...</p>
      </motion.div>
    </div>
  );
}
