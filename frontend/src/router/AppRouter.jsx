import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Login from '../pages/Login';
import Dashboard from '../pages/Dashboard';
import Bookings from '../pages/Bookings';
import BookingNew from '../pages/BookingNew';
import BookingDetail from '../pages/BookingDetail';
import BookingEdit from '../pages/BookingEdit';
import Containers from '../pages/Containers';
import ContainerNew from '../pages/ContainerNew';
import ContainerDetail from '../pages/ContainerDetail';
import ContainerEdit from '../pages/ContainerEdit';
import Clients from '../pages/Clients';
import ClientNew from '../pages/ClientNew';
import ClientDetail from '../pages/ClientDetail';
import ClientEdit from '../pages/ClientEdit';
import Vehicles from '../pages/Vehicles';
import VehicleNew from '../pages/VehicleNew';
import VehicleDetail from '../pages/VehicleDetail';
import VehicleEdit from '../pages/VehicleEdit';
import Drivers from '../pages/Drivers';
import DriverNew from '../pages/DriverNew';
import DriverDetail from '../pages/DriverDetail';
import DriverEdit from '../pages/DriverEdit';
import Fuel from '../pages/Fuel';
import Notifications from '../pages/Notifications';
import Downloads from '../pages/Downloads';
import FuelNew from '../pages/FuelNew';
import FuelDetail from '../pages/FuelDetail';
import FuelEdit from '../pages/FuelEdit';
import ImportFiles from '../pages/ImportFiles';
import BillingItems from '../pages/BillingItems';
import ThirdParties from '../pages/ThirdParties';
import BillingSettings from '../pages/BillingSettings';
import BillingFiles from '../pages/BillingFiles';
import BillingFileNew from '../pages/BillingFileNew';
import BillingFileDetail from '../pages/BillingFileDetail';
import BillingFileEdit from '../pages/BillingFileEdit';
import Profile from '../pages/Profile';
import MyAccess from '../pages/profile/MyAccess';
import PersonalInfo from '../pages/profile/PersonalInfo';
import ProfessionalAccount from '../pages/profile/ProfessionalAccount';
import Security from '../pages/profile/Security';
import ChangePassword from '../pages/ChangePassword';
import UsersAdmin from '../pages/UsersAdmin';
import SharedExitDocument from '../pages/SharedExitDocument';
import VerifyExitDocument from '../pages/VerifyExitDocument';
import Layout from '../components/Layout';
import Loader from '../components/Loader';
import PrivateRoute, { CHANGE_PASSWORD_PATH } from '../components/PrivateRoute';
import RequirePermission from '../components/RequirePermission';
import { useAuth } from '../context/AuthContext';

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
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<Login />} />
      {/* Sans compte : lien de partage d'un bon de sortie et vérification de son QR (le serveur limite le débit). */}
      <Route path="/bon/:token" element={<SharedExitDocument />} />
      <Route path="/verification/:number/:code" element={<VerifyExitDocument />} />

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
          <Route element={<RequirePermission permission="fuel:read" />}>
            <Route path="/fuel" element={<Fuel />} />
            <Route path="/fuel/:id" element={<FuelDetail />} />
          </Route>
          {/* Saisie d'un plein : admin, supervisor et operator ; modification : admin, supervisor. */}
          <Route element={<RequirePermission permission="fuel:create" />}>
            <Route path="/fuel/new" element={<FuelNew />} />
          </Route>
          <Route element={<RequirePermission permission="fuel:update" />}>
            <Route path="/fuel/:id/edit" element={<FuelEdit />} />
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
            <Route path="/facturation/dossiers" element={<BillingFiles />} />
            <Route path="/facturation/dossiers/:id" element={<BillingFileDetail />} />
          </Route>
          <Route element={<RequirePermission permission="billing:create" />}>
            <Route path="/facturation/dossiers/nouveau" element={<BillingFileNew />} />
          </Route>
          <Route element={<RequirePermission permission="billing:update" />}>
            <Route path="/facturation/dossiers/:id/modifier" element={<BillingFileEdit />} />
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
  );
}

export default function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
