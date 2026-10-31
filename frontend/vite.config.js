import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        // Bibliothèques rarement modifiées dans leur propre fichier : elles restent en cache entre deux livraisons.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[/](react|react-dom|react-router|react-router-dom|scheduler)[/]/, priority: 20 },
            { name: 'query', test: /node_modules[/]@tanstack[/]/, priority: 15 },
            { name: 'vendor', test: /node_modules/, priority: 10 },
          ],
        },
      },
    },
  },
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
      // Modules auth, comptes, droits, bookings et containers : 70 % minimum, fichier par fichier.
      // (BookingNew et BookingEdit sont encore des pages provisoires.)
      thresholds: {
        'src/{context/AuthContext.jsx,services/{api,apiUtils,authService,bookingService,containerService,userService}.js,pages/{Login,Bookings,BookingDetail,Containers,ContainerNew,Profile,ChangePassword,UsersAdmin}.jsx,components/{PrivateRoute,Layout,RoleGuard,RequirePermission,AccessDenied,PasswordInput,PasswordStrength,ChangePasswordForm,ReasonDialog,ErrorBoundary,Modal,CopyButton,RoleRadioGroup,TemporaryPasswordField,UserDialogs}.jsx,hooks/{useBookings,useContainers,useAccount,useUsers}.js,utils/{bookingStats,access,passwordStrength,passwordGenerator,date}.js,router/AppRouter.jsx}': {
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
