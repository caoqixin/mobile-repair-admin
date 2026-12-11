import React from "react";
import { Authenticated, I18nProvider, Refine } from "@refinedev/core";

import { ErrorComponent, useNotificationProvider } from "@refinedev/antd";
import "@ant-design/v5-patch-for-react-19";
import "@refinedev/antd/dist/reset.css";

import routerProvider, {
  CatchAllNavigate,
  DocumentTitleHandler,
  NavigateToResource,
  UnsavedChangesNotifier,
} from "@refinedev/react-router";
import { liveProvider } from "@refinedev/supabase";
import { App as AntdApp } from "antd";
import { BrowserRouter, Outlet, Route, Routes } from "react-router";
import { Header } from "./components/header";
import { ColorModeContextProvider } from "./contexts/color-mode";
import { CategoryCreate, CategoryEdit, CategoryList } from "./pages/categories";
import authProvider from "./providers/auth";
import { dataProvider } from "./providers/data";
import { supabaseClient } from "./providers/supabase-client";
import { useTranslation } from "react-i18next";
import { ThemedLayout } from "./components/layout";
import { ThemedSider } from "./components/layout/sider";
import { ThemedTitle } from "./components/layout/title";
import { resources } from "./resources";
import { customTitleHandler } from "./lib/customTitleHandler";
import { accessControlProvider } from "./providers/accessControlProvider";
import { ResourceGuard } from "./components/guards/resource-guard";
import { LayoutLoading } from "./components/loadings";

// lazy load
// Dashboard
const Dashboard = React.lazy(() =>
  import("./pages/dashboard").then((module) => ({ default: module.Dashboard })),
);

// Quote
const Quote = React.lazy(() =>
  import("./pages/quote/list").then((module) => ({ default: module.Quote })),
);

// Repair Orders
const RepairOrderCreate = React.lazy(() =>
  import("./pages/repair-orders").then((module) => ({
    default: module.RepairOrderCreate,
  })),
);
const RepairOrderEdit = React.lazy(() =>
  import("./pages/repair-orders").then((module) => ({
    default: module.RepairOrderEdit,
  })),
);
const RepairOrderList = React.lazy(() =>
  import("./pages/repair-orders").then((module) => ({
    default: module.RepairOrderList,
  })),
);
const RepairOrderShow = React.lazy(() =>
  import("./pages/repair-orders").then((module) => ({
    default: module.RepairOrderShow,
  })),
);

// Sales Orders
const SalesOrderCreate = React.lazy(() =>
  import("./pages/sales-orders").then((module) => ({
    default: module.SalesOrderCreate,
  })),
);
const SalesOrderList = React.lazy(() =>
  import("./pages/sales-orders").then((module) => ({
    default: module.SalesOrderList,
  })),
);
const SalesOrderShow = React.lazy(() =>
  import("./pages/sales-orders").then((module) => ({
    default: module.SalesOrderShow,
  })),
);

// Customers
const CustomerCreate = React.lazy(() =>
  import("./pages/customers").then((module) => ({
    default: module.CustomerCreate,
  })),
);
const CustomerEdit = React.lazy(() =>
  import("./pages/customers").then((module) => ({
    default: module.CustomerEdit,
  })),
);
const CustomerList = React.lazy(() =>
  import("./pages/customers").then((module) => ({
    default: module.CustomerList,
  })),
);
const CustomerShow = React.lazy(() =>
  import("./pages/customers").then((module) => ({
    default: module.CustomerShow,
  })),
);

// Inventory Components
const InventoryComponentsCreate = React.lazy(() =>
  import("./pages/inventory-components").then((module) => ({
    default: module.InventoryComponentsCreate,
  })),
);
const InventoryComponentsEdit = React.lazy(() =>
  import("./pages/inventory-components").then((module) => ({
    default: module.InventoryComponentsEdit,
  })),
);
const InventoryComponentsList = React.lazy(() =>
  import("./pages/inventory-components").then((module) => ({
    default: module.InventoryComponentsList,
  })),
);
const InventoryComponentsShow = React.lazy(() =>
  import("./pages/inventory-components").then((module) => ({
    default: module.InventoryComponentsShow,
  })),
);

// Inventory Items
const InventoryItemsCreate = React.lazy(() =>
  import("./pages/inventory-items").then((module) => ({
    default: module.InventoryItemsCreate,
  })),
);
const InventoryItemsEdit = React.lazy(() =>
  import("./pages/inventory-items").then((module) => ({
    default: module.InventoryItemsEdit,
  })),
);
const InventoryItemsList = React.lazy(() =>
  import("./pages/inventory-items").then((module) => ({
    default: module.InventoryItemsList,
  })),
);
const InventoryItemsShow = React.lazy(() =>
  import("./pages/inventory-items").then((module) => ({
    default: module.InventoryItemsShow,
  })),
);

// Purchase Orders
const PurchaseOrderCreate = React.lazy(() =>
  import("./pages/purchase-orders").then((module) => ({
    default: module.PurchaseOrderCreate,
  })),
);
const PurchaseOrderEdit = React.lazy(() =>
  import("./pages/purchase-orders").then((module) => ({
    default: module.PurchaseOrderEdit,
  })),
);
const PurchaseOrderList = React.lazy(() =>
  import("./pages/purchase-orders").then((module) => ({
    default: module.PurchaseOrderList,
  })),
);
const PurchaseOrderShow = React.lazy(() =>
  import("./pages/purchase-orders").then((module) => ({
    default: module.PurchaseOrderShow,
  })),
);

// Stock Entries
const StockEntriesCreate = React.lazy(() =>
  import("./pages/stock-entries").then((module) => ({
    default: module.StockEntriesCreate,
  })),
);
const StockEntriesList = React.lazy(() =>
  import("./pages/stock-entries").then((module) => ({
    default: module.StockEntriesList,
  })),
);
const StockEntriesShow = React.lazy(() =>
  import("./pages/stock-entries").then((module) => ({
    default: module.StockEntriesShow,
  })),
);

// Suppliers
const SupplierCreate = React.lazy(() =>
  import("./pages/suppliers").then((module) => ({
    default: module.SupplierCreate,
  })),
);
const SupplierEdit = React.lazy(() =>
  import("./pages/suppliers").then((module) => ({
    default: module.SupplierEdit,
  })),
);
const SupplierList = React.lazy(() =>
  import("./pages/suppliers").then((module) => ({
    default: module.SupplierList,
  })),
);

// Transactions
const TransactionsCreate = React.lazy(() =>
  import("./pages/transactions").then((module) => ({
    default: module.TransactionsCreate,
  })),
);
const TransactionsList = React.lazy(() =>
  import("./pages/transactions").then((module) => ({
    default: module.TransactionsList,
  })),
);

// Device Models
const DeviceModelCreate = React.lazy(() =>
  import("./pages/device-models").then((module) => ({
    default: module.DeviceModelCreate,
  })),
);
const DeviceModelEdit = React.lazy(() =>
  import("./pages/device-models").then((module) => ({
    default: module.DeviceModelEdit,
  })),
);
const DeviceModelList = React.lazy(() =>
  import("./pages/device-models").then((module) => ({
    default: module.DeviceModelList,
  })),
);
const DeviceModelShow = React.lazy(() =>
  import("./pages/device-models").then((module) => ({
    default: module.DeviceModelShow,
  })),
);

// Faults
const FaultCreate = React.lazy(() =>
  import("./pages/faults").then((module) => ({ default: module.FaultCreate })),
);
const FaultEdit = React.lazy(() =>
  import("./pages/faults").then((module) => ({ default: module.FaultEdit })),
);
const FaultList = React.lazy(() =>
  import("./pages/faults").then((module) => ({ default: module.FaultList })),
);

// Profiles
const ProfileCreate = React.lazy(() =>
  import("./pages/profiles").then((module) => ({
    default: module.ProfileCreate,
  })),
);
const ProfileEdit = React.lazy(() =>
  import("./pages/profiles").then((module) => ({
    default: module.ProfileEdit,
  })),
);
const ProfileList = React.lazy(() =>
  import("./pages/profiles").then((module) => ({
    default: module.ProfileList,
  })),
);

// Warranties
const WarrantyList = React.lazy(() =>
  import("./pages/warranties").then((module) => ({
    default: module.WarrantyList,
  })),
);
const WarrantyShow = React.lazy(() =>
  import("./pages/warranties").then((module) => ({
    default: module.WarrantyShow,
  })),
);

// Auth Page
const AuthPage = React.lazy(() =>
  import("./components/pages/auth").then((module) => ({
    default: module.AuthPage,
  })),
);

// My Profile
const MyProfile = React.lazy(() =>
  import("./pages/my-profile").then((module) => ({
    default: module.MyProfile,
  })),
);

const MfaVerifyPage = React.lazy(() =>
  import("./components/pages/auth/components/mfa-verify").then((module) => ({
    default: module.MfaVerifyPage,
  })),
);

function App() {
  const { t, i18n } = useTranslation();

  // i18next 的 `t` 重载类型过窄；只在这一次调用处放宽参数类型，
  // 不在业务代码里引入 any。
  const translateRaw = t as unknown as (
    key: string,
    options?: Record<string, unknown>,
  ) => unknown;

  const i18nProvider: I18nProvider = {
    translate: (key: string, options?: Record<string, unknown>) =>
      String(translateRaw(key, options)),
    changeLocale: (lang: string) => i18n.changeLanguage(lang),
    getLocale: () => i18n.language,
  };

  return (
    <BrowserRouter>
      <ColorModeContextProvider>
        <AntdApp>
          <Refine
            dataProvider={dataProvider}
            liveProvider={liveProvider(supabaseClient)}
            authProvider={authProvider}
            routerProvider={routerProvider}
            notificationProvider={useNotificationProvider}
            accessControlProvider={accessControlProvider}
            i18nProvider={i18nProvider}
            resources={resources}
            options={{
              syncWithLocation: true,
              warnWhenUnsavedChanges: true,
              projectId: "JXabbB-6wc3D6-tgE9yj",
              liveMode: "auto",
            }}
          >
            <Routes>
              <Route
                element={
                  <Authenticated
                    key="authenticated-inner"
                    fallback={<CatchAllNavigate to="/login" />}
                  >
                    <ThemedLayout
                      Header={Header}
                      Sider={(props) => <ThemedSider {...props} fixed />}
                      Title={(props) => (
                        <ThemedTitle {...props} text="Luna Tech" icon="LT" />
                      )}
                    >
                      <React.Suspense fallback={<LayoutLoading />}>
                        <Outlet />
                      </React.Suspense>
                    </ThemedLayout>
                  </Authenticated>
                }
              >
                <Route
                  index
                  element={
                    <ResourceGuard resource="dashboard">
                      <Dashboard />
                    </ResourceGuard>
                  }
                />

                <Route
                  path="/quote"
                  element={
                    <ResourceGuard resource="quote">
                      <Quote />
                    </ResourceGuard>
                  }
                />

                <Route path="/repairs">
                  <Route index element={<ResourceGuard resource="repair_orders" action="list">
                        <RepairOrderList />
                      </ResourceGuard>} />
                  <Route path="create" element={<ResourceGuard resource="repair_orders" action="create">
                        <RepairOrderCreate />
                      </ResourceGuard>} />
                  <Route path="edit/:id" element={<ResourceGuard resource="repair_orders" action="edit">
                        <RepairOrderEdit />
                      </ResourceGuard>} />
                  <Route path="show/:id" element={<ResourceGuard resource="repair_orders" action="show">
                        <RepairOrderShow />
                      </ResourceGuard>} />
                </Route>
                <Route path="/sales">
                  <Route index element={<ResourceGuard resource="sales_orders" action="list">
                        <SalesOrderList />
                      </ResourceGuard>} />
                  <Route path="create" element={<ResourceGuard resource="sales_orders" action="create">
                        <SalesOrderCreate />
                      </ResourceGuard>} />
                  <Route path="show/:id" element={<ResourceGuard resource="sales_orders" action="show">
                        <SalesOrderShow />
                      </ResourceGuard>} />
                </Route>
                <Route path="/customers">
                  <Route index element={<ResourceGuard resource="customers" action="list">
                        <CustomerList />
                      </ResourceGuard>} />
                  <Route path="create" element={<ResourceGuard resource="customers" action="create">
                        <CustomerCreate />
                      </ResourceGuard>} />
                  <Route path="edit/:id" element={<ResourceGuard resource="customers" action="edit">
                        <CustomerEdit />
                      </ResourceGuard>} />
                  <Route path="show/:id" element={<ResourceGuard resource="customers" action="show">
                        <CustomerShow />
                      </ResourceGuard>} />
                </Route>
                <Route path="/warranties">
                  <Route index element={<ResourceGuard resource="warranties" action="list">
                        <WarrantyList />
                      </ResourceGuard>} />
                  <Route path="show/:id" element={<ResourceGuard resource="warranties" action="show">
                        <WarrantyShow />
                      </ResourceGuard>} />
                </Route>
                <Route path="/inventory_components">
                  <Route index element={<ResourceGuard resource="inventory_components" action="list">
                        <InventoryComponentsList />
                      </ResourceGuard>} />
                  <Route
                    path="create"
                    element={<ResourceGuard resource="inventory_components" action="create">
                        <InventoryComponentsCreate />
                      </ResourceGuard>}
                  />
                  <Route
                    path="edit/:id"
                    element={<ResourceGuard resource="inventory_components" action="edit">
                        <InventoryComponentsEdit />
                      </ResourceGuard>}
                  />
                  <Route
                    path="show/:id"
                    element={<ResourceGuard resource="inventory_components" action="show">
                        <InventoryComponentsShow />
                      </ResourceGuard>}
                  />
                </Route>
                <Route path="/inventory_items">
                  <Route index element={<ResourceGuard resource="inventory_items" action="list">
                        <InventoryItemsList />
                      </ResourceGuard>} />
                  <Route path="create" element={<ResourceGuard resource="inventory_items" action="create">
                        <InventoryItemsCreate />
                      </ResourceGuard>} />
                  <Route path="edit/:id" element={<ResourceGuard resource="inventory_items" action="edit">
                        <InventoryItemsEdit />
                      </ResourceGuard>} />
                  <Route path="show/:id" element={<ResourceGuard resource="inventory_items" action="show">
                        <InventoryItemsShow />
                      </ResourceGuard>} />
                </Route>
                {/* 供应链 */}
                <Route path="/supply-chain">
                  <Route path="orders">
                    <Route index element={<ResourceGuard resource="purchase_orders" action="list">
                        <PurchaseOrderList />
                      </ResourceGuard>} />
                    <Route path="create" element={<ResourceGuard resource="purchase_orders" action="create">
                        <PurchaseOrderCreate />
                      </ResourceGuard>} />
                    <Route path="edit/:id" element={<ResourceGuard resource="purchase_orders" action="edit">
                        <PurchaseOrderEdit />
                      </ResourceGuard>} />
                    <Route path="show/:id" element={<ResourceGuard resource="purchase_orders" action="show">
                        <PurchaseOrderShow />
                      </ResourceGuard>} />
                  </Route>
                  <Route path="entries">
                    <Route index element={<ResourceGuard resource="stock_entries" action="list">
                        <StockEntriesList />
                      </ResourceGuard>} />
                    <Route path="create" element={<ResourceGuard resource="stock_entries" action="create">
                        <StockEntriesCreate />
                      </ResourceGuard>} />
                    <Route path="show/:id" element={<ResourceGuard resource="stock_entries" action="show">
                        <StockEntriesShow />
                      </ResourceGuard>} />
                  </Route>
                </Route>

                {/* 供应商 */}
                <Route path="/suppliers">
                  <Route index element={<ResourceGuard resource="suppliers" action="list">
                        <SupplierList />
                      </ResourceGuard>} />
                  <Route path="create" element={<ResourceGuard resource="suppliers" action="create">
                        <SupplierCreate />
                      </ResourceGuard>} />
                  <Route path="edit/:id" element={<ResourceGuard resource="suppliers" action="edit">
                        <SupplierEdit />
                      </ResourceGuard>} />
                </Route>
                {/* 财务 */}
                <Route path="/finance">
                  <Route path="transactions">
                    <Route index element={<ResourceGuard resource="transactions" action="list">
                        <TransactionsList />
                      </ResourceGuard>} />
                    <Route path="create" element={<ResourceGuard resource="transactions" action="create">
                        <TransactionsCreate />
                      </ResourceGuard>} />
                  </Route>
                </Route>

                {/* 设置 */}
                <Route path="/settings">
                  <Route path="models">
                    <Route index element={<ResourceGuard resource="device_models" action="list">
                        <DeviceModelList />
                      </ResourceGuard>} />
                    <Route path="create" element={<ResourceGuard resource="device_models" action="create">
                        <DeviceModelCreate />
                      </ResourceGuard>} />
                    <Route path="edit/:id" element={<ResourceGuard resource="device_models" action="edit">
                        <DeviceModelEdit />
                      </ResourceGuard>} />
                    <Route path="show/:id" element={<ResourceGuard resource="device_models" action="show">
                        <DeviceModelShow />
                      </ResourceGuard>} />
                  </Route>
                  <Route path="categories">
                    <Route index element={<ResourceGuard resource="categories" action="list">
                        <CategoryList />
                      </ResourceGuard>} />
                    <Route path="create" element={<ResourceGuard resource="categories" action="create">
                        <CategoryCreate />
                      </ResourceGuard>} />
                    <Route path="edit/:id" element={<ResourceGuard resource="categories" action="edit">
                        <CategoryEdit />
                      </ResourceGuard>} />
                  </Route>
                  <Route path="faults">
                    <Route index element={<ResourceGuard resource="faults" action="list">
                        <FaultList />
                      </ResourceGuard>} />
                    <Route path="create" element={<ResourceGuard resource="faults" action="create">
                        <FaultCreate />
                      </ResourceGuard>} />
                    <Route path="edit/:id" element={<ResourceGuard resource="faults" action="edit">
                        <FaultEdit />
                      </ResourceGuard>} />
                  </Route>
                  <Route path="staff">
                    <Route index element={<ResourceGuard resource="profiles" action="list">
                        <ProfileList />
                      </ResourceGuard>} />
                    <Route path="create" element={<ResourceGuard resource="profiles" action="create">
                        <ProfileCreate />
                      </ResourceGuard>} />
                    <Route path="edit/:id" element={<ResourceGuard resource="profiles" action="edit">
                        <ProfileEdit />
                      </ResourceGuard>} />
                  </Route>
                </Route>

                {/* 个人中心 */}
                <Route path="/my" element={<MyProfile />} />

                <Route path="*" element={<ErrorComponent />} />
              </Route>
              <Route
                element={
                  <Authenticated
                    key="authenticated-outer"
                    fallback={<Outlet />}
                  >
                    <NavigateToResource />
                  </Authenticated>
                }
              >
                <Route
                  path="/login"
                  element={
                    <AuthPage
                      type="login"
                      registerLink={false}
                      title="Luna Tech Admin"
                    />
                  }
                />
                <Route
                  path="/forgot-password"
                  element={
                    <AuthPage title="Luna Tech Admin" type="forgotPassword" />
                  }
                />
              </Route>

              {/*
                A24：密码恢复链接会建立有效会话，因此不能放在“已登录就跳转”的路由组里，
                否则用户永远看不到设置新密码的表单。
              */}
              <Route
                path="/update-password"
                element={
                  <AuthPage title="Luna Tech Admin" type="updatePassword" />
                }
              />
              <Route path="/mfa-verify" element={<MfaVerifyPage />} />
            </Routes>

            <UnsavedChangesNotifier />
            <DocumentTitleHandler handler={customTitleHandler} />
          </Refine>
        </AntdApp>
      </ColorModeContextProvider>
    </BrowserRouter>
  );
}

export default App;
