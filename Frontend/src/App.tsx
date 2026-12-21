import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AdminLayout } from "./components/AdminLayout";
import { ChannelLayout, RequireCaseRole, RequireChannelAdmin, RequirePlanFeature } from "./components/ChannelLayout";
import { AccountPage } from "./pages/AccountPage";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { AuditPage } from "./pages/AuditPage";
import { MailPage } from "./pages/MailPage";
import { OverviewPage } from "./pages/OverviewPage";
import { SystemPage } from "./pages/SystemPage";
import { TeamPage } from "./pages/TeamPage";
import { ConsultantsPage } from "./pages/ConsultantsPage";
import { ConsultantHomePage } from "./pages/consultant/ConsultantHomePage";
import { ConsultantLoginPage } from "./pages/consultant/ConsultantLoginPage";
import { TenantCreatePage } from "./pages/TenantCreatePage";
import { TenantDetailPage } from "./pages/TenantDetailPage";
import { PlansPage } from "./pages/PlansPage";
import { PortalTermsPage } from "./pages/portal/PortalTermsPage";
import { UsagePage } from "./pages/UsagePage";
import { TenantLoginPage } from "./pages/TenantLoginPage";
import { TenantsListPage } from "./pages/TenantsListPage";
import { AccessLogPage } from "./pages/channel/AccessLogPage";
import { ChannelAccountPage } from "./pages/channel/ChannelAccountPage";
import { CaseDetailPage } from "./pages/channel/CaseDetailPage";
import { CasesPage } from "./pages/channel/CasesPage";
import { ChannelAreasPage } from "./pages/channel/ChannelAreasPage";
import { ChannelAuditPage } from "./pages/channel/ChannelAuditPage";
import { ChannelBrandingPage } from "./pages/channel/ChannelBrandingPage";
import { ChannelCategoriesPage } from "./pages/channel/ChannelCategoriesPage";
import { ChannelFlowsPage } from "./pages/channel/ChannelFlowsPage";
import { ChannelHomePage } from "./pages/channel/ChannelHomePage";
import { ChannelMailPage } from "./pages/channel/ChannelMailPage";
import { ChannelPortalPage } from "./pages/channel/ChannelPortalPage";
import { ChannelSettingsPage } from "./pages/channel/ChannelSettingsPage";
import { ChannelUsersPage } from "./pages/channel/ChannelUsersPage";
import { DeadlinesPage } from "./pages/channel/DeadlinesPage";
import { FlowGuidePage } from "./pages/channel/FlowGuidePage";
import { MessagesPage } from "./pages/channel/MessagesPage";
import { ReportsPage } from "./pages/channel/ReportsPage";
import { RegisterCasePage } from "./pages/channel/RegisterCasePage";
import { ResourcesPage } from "./pages/channel/ResourcesPage";
import { PortalHomePage } from "./pages/portal/PortalHomePage";
import { PortalLayout } from "./pages/portal/PortalLayout";
import { PortalReportPage } from "./pages/portal/PortalReportPage";
import { PortalTrackPage } from "./pages/portal/PortalTrackPage";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/admin/login" replace />} />

        {/* global_admin (equipo BeeHives) */}
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="overview" replace />} />
          <Route path="overview" element={<OverviewPage />} />
          <Route path="tenants" element={<TenantsListPage />} />
          <Route path="tenants/new" element={<TenantCreatePage />} />
          <Route path="tenants/:slug" element={<TenantDetailPage />} />
          <Route path="plans" element={<PlansPage />} />
          <Route path="usage" element={<UsagePage />} />
          <Route path="team" element={<TeamPage />} />
          <Route path="consultants" element={<ConsultantsPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="system" element={<SystemPage />} />
          <Route path="mail" element={<MailPage />} />
          <Route path="account" element={<AccountPage />} />
        </Route>

        {/* Panel de cada empresa, identificada por su slug. El menú depende del rol. */}
        {/* Portal de consultores BeeHives (antes de /:slug para que «consultor» no se tome como empresa). */}
        <Route path="/consultor/login" element={<ConsultantLoginPage />} />
        <Route path="/consultor" element={<ConsultantHomePage />} />
        <Route path="/:slug/login" element={<TenantLoginPage />} />
        {/* Portal público del denunciante: sin sesión, cada empresa en su propia base */}
        <Route path="/:slug/denuncias" element={<PortalLayout />}>
          <Route index element={<PortalHomePage />} />
          <Route path="nueva" element={<PortalReportPage />} />
          <Route path="seguimiento" element={<PortalTrackPage />} />
          <Route path="terminos" element={<PortalTermsPage />} />
        </Route>
        <Route path="/:slug" element={<ChannelLayout />}>
          <Route index element={<ChannelHomePage />} />
          <Route path="account" element={<ChannelAccountPage />} />
          {/* Guía del flujo de denuncias: para todos los roles de la empresa */}
          <Route path="flows" element={<FlowGuidePage />} />
          {/* Denuncias: gestor, investigador, resolutor y auditor */}
          <Route element={<RequireCaseRole />}>
            <Route path="cases" element={<CasesPage />} />
            <Route path="cases/:id" element={<CaseDetailPage />} />
            <Route path="resources" element={<ResourcesPage />} />
          </Route>
          <Route element={<RequireCaseRole only={["case_manager"]} />}>
            <Route path="unassigned" element={<CasesPage scope="unassigned" />} />
            <Route element={<RequirePlanFeature feature="register_cases" />}>
              <Route path="cases/new" element={<RegisterCasePage />} />
            </Route>
          </Route>
          <Route element={<RequireCaseRole only={["resolver"]} />}>
            <Route path="resolved" element={<CasesPage scope="resolved" />} />
          </Route>
          <Route element={<RequireCaseRole only={["case_manager", "investigator", "auditor"]} />}>
            <Route path="deadlines" element={<DeadlinesPage />} />
          </Route>
          <Route element={<RequireCaseRole only={["case_manager", "investigator"]} />}>
            <Route path="messages" element={<MessagesPage />} />
          </Route>
          <Route element={<RequireCaseRole only={["case_manager", "resolver", "auditor"]} />}>
            <Route element={<RequirePlanFeature feature="reports" />}>
              <Route path="reports" element={<ReportsPage />} />
            </Route>
          </Route>
          <Route element={<RequireCaseRole only={["auditor"]} />}>
            <Route path="access-log" element={<AccessLogPage />} />
          </Route>
          {/* Configuración del canal: solo client_admin */}
          <Route element={<RequireChannelAdmin />}>
            <Route path="users" element={<ChannelUsersPage />} />
            <Route path="areas" element={<ChannelAreasPage />} />
            <Route path="categories" element={<ChannelCategoriesPage />} />
            <Route path="portal" element={<ChannelPortalPage />} />
            <Route element={<RequirePlanFeature feature="branding" />}>
              <Route path="branding" element={<ChannelBrandingPage />} />
            </Route>
            <Route element={<RequirePlanFeature feature="custom_smtp" />}>
              <Route path="mail" element={<ChannelMailPage />} />
            </Route>
            <Route path="settings" element={<ChannelSettingsPage />} />
            <Route element={<RequirePlanFeature feature="custom_flows" />}>
              <Route path="flow-settings" element={<ChannelFlowsPage />} />
            </Route>
            <Route path="audit" element={<ChannelAuditPage />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
