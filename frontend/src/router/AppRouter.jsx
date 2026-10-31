import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Layout from '../components/Layout';
import Loader from '../components/Loader';
import PrivateRoute, { CHANGE_PASSWORD_PATH } from '../components/PrivateRoute';
import RequirePermission from '../components/RequirePermission';
import { useAuth } from '../context/AuthContext';

// Chaque page est un morceau chargé à la demande : le premier affichage ne télécharge que le socle
// (menu, connexion), puis les autres pages sont préchargées en arrière-plan, pour une navigation immédiate.
const PAGE_LOADERS = [];
function page(loader) {
  PAGE_LOADERS.push(loader);
  return lazy(loader);
}

const Login = page(() => import('../pages/Login'));
const Dashboard = page(() => import('../pages/Dashboard'));
const Bookings = page(() => import('../pages/Bookings'));
const BookingNew = page(() => import('../pages/BookingNew'));
const BookingDetail = page(() => import('../pages/BookingDetail'));
const BookingEdit = page(() => import('../pages/BookingEdit'));
const Containers = page(() => import('../pages/Containers'));
const ContainerNew = page(() => import('../pages/ContainerNew'));
const ContainerDetail = page(() => import('../pages/ContainerDetail'));
const ContainerEdit = page(() => import('../pages/ContainerEdit'));
const Clients = page(() => import('../pages/Clients'));
const ClientNew = page(() => import('../pages/ClientNew'));
const ClientDetail = page(() => import('../pages/ClientDetail'));
const ClientEdit = page(() => import('../pages/ClientEdit'));
const Vehicles = page(() => import('../pages/Vehicles'));
const VehicleNew = page(() => import('../pages/VehicleNew'));
const VehicleDetail = page(() => import('../pages/VehicleDetail'));
const VehicleEdit = page(() => import('../pages/VehicleEdit'));
const Drivers = page(() => import('../pages/Drivers'));
const DriverNew = page(() => import('../pages/DriverNew'));
const DriverDetail = page(() => import('../pages/DriverDetail'));
const DriverEdit = page(() => import('../pages/DriverEdit'));
const Notifications = page(() => import('../pages/Notifications'));
const Downloads = page(() => import('../pages/Downloads'));
const ImportFiles = page(() => import('../pages/ImportFiles'));
const BillingItems = page(() => import('../pages/BillingItems'));
const ThirdParties = page(() => import('../pages/ThirdParties'));
const BillingSettings = page(() => import('../pages/BillingSettings'));
const BillingFiles = page(() => import('../pages/BillingFiles'));
const BillingFileNew = page(() => import('../pages/BillingFileNew'));
const BillingFileDetail = page(() => import('../pages/BillingFileDetail'));
const BillingFileEdit = page(() => import('../pages/BillingFileEdit'));
const Invoices = page(() => import('../pages/Invoices'));
const InvoiceDetail = page(() => import('../pages/InvoiceDetail'));
const VerifyInvoice = page(() => import('../pages/VerifyInvoice'));
const Profile = page(() => import('../pages/Profile'));
const MyAccess = page(() => import('../pages/profile/MyAccess'));
const PersonalInfo = page(() => import('../pages/profile/PersonalInfo'));
const ProfessionalAccount = page(() => import('../pages/profile/ProfessionalAccount'));
const Security = page(() => import('../pages/profile/Security'));
const ChangePassword = page(() => import('../pages/ChangePassword'));
const UsersAdmin = page(() => import('../pages/UsersAdmin'));
const SharedExitDocument = page(() => import('../pages/SharedExitDocument'));
const VerifyExitDocument = page(() => import('../pages/VerifyExitDocument'));

function RootRedirect() {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return <Loader />;
  }

  return <Navigate to={isAuthenticated ? '/dashboard' : '/login'} replace />;
}

// Ancienne adresse d'une page déplacée : même page à sa nouvelle adresse, filtres de l'URL conservés.
function MovedTo({ to }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}

/**
 * Routes de l'application. Chaque page métier exige la permission correspondante
 * (mêmes noms que le backend) ; sans elle, « Accès refusé ».
 */
export function AppRoutes() {
  const { isAuthenticated } = useAuth();
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    // Quand le navigateur est au repos, les autres pages se téléchargent (échec ignoré : chargées à la demande).
    const preload = () => PAGE_LOADERS.forEach((load) => load().catch(() => {}));
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(preload, { timeout: 4000 });
      return () => window.cancelIdleCallback(handle);
    }
    const handle = window.setTimeout(preload, 1500);
    return () => window.clearTimeout(handle);
  }, [isAuthenticated]);

  return (
    <Suspense fallback={<Loader />}>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/login" element={<Login />} />
        {/* Sans compte : lien de partage d'un bon de sortie et vérification de son QR (le serveur limite le débit). */}
        <Route path="/bon/:token" element={<SharedExitDocument />} />
        <Route path="/verification/:number/:code" element={<VerifyExitDocument />} />
        <Route path="/verification/facture/:number/:code" element={<VerifyInvoice />} />
  
        <Route element={<PrivateRoute />}>
          {/* Écran plein, sans menu : rien d'autre n'est accessible avant le changement. */}
          <Route path={CHANGE_PASSWORD_PATH} element={<ChangePassword />} />
  
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/profil" element={<Profile />} />
            <Route path="/profil/informations" element={<PersonalInfo />} />
            <Route path="/profil/securite" element={<Security />} />
            <Route path="/profil/compte" element={<ProfessionalAccount />} />
            <Route path="/profil/acces" element={<MyAccess />} />
            {/* Pour tous : le serveur ne renvoie que les alertes permises à chacun. */}
            <Route path="/notifications" element={<Notifications />} />
            {/* Pour tous : chacun ses exports ; le serveur vérifie le droit du module à chaque action. */}
            <Route path="/profil/telechargements" element={<Downloads />} />
            <Route path="/telechargements" element={<MovedTo to="/profil/telechargements" />} />
  
            <Route element={<RequirePermission permission="bookings:read" />}>
              <Route path="/bookings" element={<Bookings />} />
              <Route path="/bookings/:id" element={<BookingDetail />} />
            </Route>
            <Route element={<RequirePermission permission="bookings:create" />}>
              <Route path="/bookings/new" element={<BookingNew />} />
            </Route>
            <Route element={<RequirePermission permission="bookings:update" />}>
              <Route path="/bookings/:id/edit" element={<BookingEdit />} />
            </Route>
  
            <Route element={<RequirePermission permission="containers:read" />}>
              <Route path="/containers" element={<Containers />} />
              <Route path="/containers/:id" element={<ContainerDetail />} />
            </Route>
            <Route element={<RequirePermission permission="containers:create" />}>
              <Route path="/containers/new" element={<ContainerNew />} />
            </Route>
            <Route element={<RequirePermission permission="containers:update" />}>
              <Route path="/containers/:id/edit" element={<ContainerEdit />} />
            </Route>
  
            <Route element={<RequirePermission permission="clients:read" />}>
              <Route path="/clients" element={<Clients />} />
              <Route path="/clients/:id" element={<ClientDetail />} />
            </Route>
            <Route element={<RequirePermission permission="clients:create" />}>
              <Route path="/clients/new" element={<ClientNew />} />
            </Route>
            <Route element={<RequirePermission permission="clients:update" />}>
              <Route path="/clients/:id/edit" element={<ClientEdit />} />
            </Route>
  
            <Route element={<RequirePermission permission="vehicles:read" />}>
              <Route path="/vehicles" element={<Vehicles />} />
              <Route path="/vehicles/:id" element={<VehicleDetail />} />
            </Route>
            <Route element={<RequirePermission permission="vehicles:create" />}>
              <Route path="/vehicles/new" element={<VehicleNew />} />
            </Route>
            <Route element={<RequirePermission permission="vehicles:update" />}>
              <Route path="/vehicles/:id/edit" element={<VehicleEdit />} />
            </Route>
            <Route element={<RequirePermission permission="drivers:read" />}>
              <Route path="/drivers" element={<Drivers />} />
              <Route path="/drivers/:id" element={<DriverDetail />} />
            </Route>
            <Route element={<RequirePermission permission="drivers:create" />}>
              <Route path="/drivers/new" element={<DriverNew />} />
            </Route>
            <Route element={<RequirePermission permission="drivers:update" />}>
              <Route path="/drivers/:id/edit" element={<DriverEdit />} />
            </Route>
            {/* Facturation : catalogue et tiers lus par tous (choix d'une ligne), paramètres par les responsables. */}
            <Route element={<RequirePermission permission="billing_items:read" />}>
              <Route path="/facturation/catalogue" element={<BillingItems />} />
            </Route>
            <Route element={<RequirePermission permission="third_parties:read" />}>
              <Route path="/facturation/tiers" element={<ThirdParties />} />
            </Route>
            <Route element={<RequirePermission permission="settings:read" />}>
              <Route path="/facturation/parametres" element={<BillingSettings />} />
            </Route>
            {/* Dossiers DEB : lecture pour tous ; ouverture et modification par le personnel. */}
            <Route element={<RequirePermission permission="billing:read" />}>
              <Route path="/facturation/tableau-de-bord" element={<MovedTo to="/dashboard" />} />
              <Route path="/facturation/dossiers" element={<BillingFiles />} />
              <Route path="/facturation/dossiers/:id" element={<BillingFileDetail />} />
            </Route>
            <Route element={<RequirePermission permission="billing:create" />}>
              <Route path="/facturation/dossiers/nouveau" element={<BillingFileNew />} />
            </Route>
            <Route element={<RequirePermission permission="billing:update" />}>
              <Route path="/facturation/dossiers/:id/modifier" element={<BillingFileEdit />} />
            </Route>
            {/* Factures : lecture pour tous ; émission depuis le dossier (responsables), annulation par l'admin. */}
            <Route element={<RequirePermission permission="invoices:read" />}>
              <Route path="/facturation/factures" element={<Invoices />} />
              <Route path="/facturation/factures/:id" element={<InvoiceDetail />} />
            </Route>
            <Route element={<RequirePermission permission="imports:create" />}>
              <Route path="/import" element={<ImportFiles />} />
            </Route>
            {/* Lecture : admin et supervisor ; actions (création, modification) : admin. */}
            <Route element={<RequirePermission permission="users:read" />}>
              <Route path="/admin/users" element={<UsersAdmin />} />
            </Route>
          </Route>
        </Route>
  
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
