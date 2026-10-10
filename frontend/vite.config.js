import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,jsx}'],
      exclude: ['src/**/__tests__/**', 'src/test/**', 'src/main.jsx'],
      // Modules auth, bookings et containers : 70 % minimum, fichier par fichier.
      // (BookingNew et BookingEdit sont encore des pages provisoires.)
      thresholds: {
        'src/{context/AuthContext.jsx,services/{api,apiUtils,authService,bookingService,containerService}.js,pages/{Login,Bookings,BookingDetail,Containers,ContainerNew}.jsx,components/PrivateRoute.jsx,hooks/{useBookings,useContainers}.js,utils/bookingStats.js}': {
          perFile: true,
          statements: 70,
          branches: 70,
          functions: 70,
          lines: 70,
        },
      },
    },
  },
});
