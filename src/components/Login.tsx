import { useState } from 'react';
import { authenticateUser, startPublicViewerSession } from '../lib/db';
import type { AuthenticatedUser } from '../lib/db';

interface LoginProps {
  onLogin: (user: AuthenticatedUser) => void | Promise<void>;
}

export default function Login({ onLogin }: LoginProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      const user = await authenticateUser(username, password);
      await onLogin(user);
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : 'Login failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-blue-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-700 to-blue-800 text-white p-8 text-center">
          <div className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4" style={{background:'rgba(255,255,255,0.2)'}}>
            <span className="text-4xl">🏛️</span>
          </div>
          <h1 className="text-2xl font-bold">DRRM Resource Management</h1>
          <p className="text-blue-200 mt-1">Province of Rizal</p>
        </div>

        {/* Login Form */}
        <div className="p-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-6 gap-3">
            <h2 className="text-xl font-semibold text-gray-800 text-center sm:text-left">LGUs Login</h2>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={async () => {
                setError('');
                setIsSubmitting(true);
                try {
                  await onLogin(startPublicViewerSession());
                } catch (loginError) {
                  setError(loginError instanceof Error ? loginError.message : 'Viewer login failed.');
                } finally {
                  setIsSubmitting(false);
                }
              }}
              className="px-4 py-2 bg-purple-100 text-purple-700 hover:bg-purple-200 disabled:opacity-60 rounded-lg text-sm font-medium transition-colors flex items-center justify-center gap-2"
            >
              <span>👁️</span> Viewers Login
            </button>
          </div>
          
          <form onSubmit={handleSubmit} className="space-y-5" autoComplete="off">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                placeholder="Enter username"
                autoComplete="off"
                autoFocus
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 pr-10"
                  placeholder="Enter password"
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700"
                  tabIndex={-1}
                >
                  {showPassword ? '🙈' : '👁️'}
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-60 font-semibold transition-colors"
            >
              {isSubmitting ? 'Signing in...' : 'Login'}
            </button>
          </form>

        </div>

      </div>
    </div>
  );
}
