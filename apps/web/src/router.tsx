import { lazy, type ReactNode } from "react";
import { createBrowserRouter, Navigate, useLocation } from "react-router-dom";

import { Shell } from "./components/layout/Shell";
import LoginPage from "./pages/LoginPage";
import { leerSesion } from "./lib/sesion";
import { puedeVerRuta } from "./lib/permisos";

const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const RegistrosPage = lazy(() => import("./pages/RegistrosPage"));
const NuevoRegistroPage = lazy(() => import("./pages/NuevoRegistroPage"));
const RegistroDetallePage = lazy(() => import("./pages/RegistroDetallePage"));
const EditarRegistroPage = lazy(() => import("./pages/EditarRegistroPage"));
const HistorialProductoPage = lazy(() => import("./pages/HistorialProductoPage"));
const AnalisisPage = lazy(() => import("./pages/AnalisisPage"));
const ProyeccionesPage = lazy(() => import("./pages/ProyeccionesPage"));
const ResumenSemanalPage = lazy(() => import("./pages/ResumenSemanalPage"));
const CargasPage = lazy(() => import("./pages/CargasPage"));
const CatalogosPage = lazy(() => import("./pages/CatalogosPage"));
const MaterialesPage = lazy(() => import("./pages/MaterialesPage"));
const ProgramasPage = lazy(() => import("./pages/ProgramasPage"));
const ReportesPage = lazy(() => import("./pages/ReportesPage"));
const AccionesCorrectivasPage = lazy(() => import("./pages/AccionesCorrectivasPage").then((m) => ({ default: m.AccionesCorrectivasPage })));

function RutaProtegida({ children }: { children: ReactNode }) {
  const location = useLocation();
  const sesion = leerSesion();
  if (!sesion) {
    return <Navigate to="/login" replace state={{ desde: location.pathname + location.search }} />;
  }
  if (!puedeVerRuta(sesion.rol, location.pathname)) {
    return <Navigate to="/" replace />;
  }
  return children;
}

export const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  {
    path: "/",
    element: (
      <RutaProtegida>
        <Shell />
      </RutaProtegida>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "registros", element: <RegistrosPage /> },
      { path: "registros/nuevo", element: <NuevoRegistroPage /> },
      { path: "registros/:id", element: <RegistroDetallePage /> },
      { path: "registros/:id/editar", element: <EditarRegistroPage /> },
      { path: "productos/:codigo", element: <HistorialProductoPage /> },
      { path: "analisis", element: <AnalisisPage /> },
      { path: "proyecciones", element: <ProyeccionesPage /> },
      { path: "resumen-semanal", element: <ResumenSemanalPage /> },
      { path: "programas", element: <ProgramasPage /> },
      { path: "reportes", element: <ReportesPage /> },
      { path: "cargas", element: <CargasPage /> },
      { path: "acciones-correctivas", element: <AccionesCorrectivasPage /> },
      { path: "catalogos", element: <CatalogosPage /> },
      { path: "materiales", element: <MaterialesPage /> },
      {
        path: "*",
        element: (
          <div className="py-16 text-center">
            <p className="text-ink text-sm font-semibold">Pantalla no encontrada</p>
            <a
              href="/"
              className="text-cyan mt-2 inline-block text-xs underline underline-offset-4"
            >
              Volver al dashboard
            </a>
          </div>
        ),
      },
    ],
  },
]);
