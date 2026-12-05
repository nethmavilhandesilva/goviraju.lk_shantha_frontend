// src/App.jsx 
import React, { useState, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

// Import All Components
const CustomerList = lazy(() => import('./components/Customers/CustomerList'));
const CustomerForm = lazy(() => import('./components/Customers/CustomerForm'));
const ItemList = lazy(() => import('./components/Items/ItemList'));
const CreateItem = lazy(() => import('./components/Items/CreateItem'));
const EditItem = lazy(() => import('./components/Items/EditItem'));
const SupplierList = lazy(() => import('./components/Suppliers/SupplierList'));
const CreateSupplier = lazy(() => import('./components/Suppliers/CreateSupplier'));
const EditSupplier = lazy(() => import('./components/Suppliers/EditSupplier'));
const GrnList = lazy(() => import('./components/Grn/GrnList'));
const CreateGrn = lazy(() => import('./components/Grn/CreateGrn'));
const EditGrn = lazy(() => import('./components/Grn/EditGrn'));
const LoanManager = lazy(() => import('./components/LoanManager/LoanManager'));
const GrnEntryForm = lazy(() => import('./components/Grn/GrnEntryForm'));
const Dashboard = lazy(() => import('./components/Dashboard/Dashboard'));
import LoginPage from './components/Auth/LoginPage';
const RegisterPage = lazy(() => import('./components/Auth/RegisterPage'));
const LoanReportView = lazy(() => import('./components/LoanReport/LoanReportView'));
import SalesEntry from './components/SalesEntry/SalesEntry';
const SupplierReport = lazy(() => import('./components/Suppliers/SupplierReport'));
const SupplierDetailsModal = lazy(() => import('./components/Suppliers/SupplierDetailsModal'));
const CommissionPage = lazy(() => import('./components/Commission/CommissionPage'));
const SupplierProfitReport = lazy(() => import('./components/Suppliers/SupplierProfitReport'));
const FinancialReport = lazy(() => import('./components/Reports/FinancialReport'));
const LoanReportManager = lazy(() => import('./components/LoanManager/LoanReportManager'));
const SupplierReport2 = lazy(() => import('./components/Reports/supplierfinalreport'));
const PrintedSalesReport = lazy(() => import('./components/Reports/PrintedSalesReport'));
const SalesReport = lazy(() => import('./components/Reports/SalesReport2'));
const PublicBill = lazy(() => import('./pages/PublicBill'));
const SupplierdobReport = lazy(() => import('./components/Suppliers/SupplierdobReport'));
const ViewSupplierBill = lazy(() => import('./pages/ViewSupplierBill'));
const FarmerLoanManager = lazy(() => import('./components/LoanManager/FarmerLoanManager'));
const SupplierReportPrinted = lazy(() => import('./components/Suppliers/SupplierReportPrinted'));
const SupplierLoanReport = lazy(() => import('./components/Reports/SupplierLoanReport'));
const SupplierFinalReport = lazy(() => import('./components/Reports/SupplierFullReport'));
import { APP_BASE } from './config/paths';

// Import Layout
import Layout from './components/Layout/Layout';

// Helper function to get basename
const getBasename = () => APP_BASE || '/';

// ✅ ProtectedRoute component — blocks access if user not logged in
const ProtectedRoute = ({ children }) => {
    const user = localStorage.getItem('user');
    const token = localStorage.getItem('token');

    if (!token) {
        return <Navigate to="/login" replace />;
    }
    return children;
};

export default function App() {
    // State for bill size and print mode
    const [billSize, setBillSize] = useState('3inch');
    const [printMode, setPrintMode] = useState('thermal');

    // Handler for bill size change
    const handleBillSizeChange = (e) => {
        setBillSize(e.target.value);
    };

    const basename = getBasename();

    return (
        <BrowserRouter basename={basename}>
            {/* Screens other than billing load only when they are first opened */}
            <Suspense fallback={<div style={{ padding: 20, textAlign: 'center' }}>Loading...</div>}>
            <Routes>
                {/* 🔒 Auth Routes: Login and Register are public */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />

                {/* 🏠 CORE ROUTES: Protected */}
                <Route
                    path="/"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <Dashboard />
                            </Layout>
                        </ProtectedRoute>
                    }
                />

                {/* CUSTOMERS */}
                <Route
                    path="/customers"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <CustomerList />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/customers/create"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <CustomerForm mode="create" />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/customers/:id/edit"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <CustomerForm mode="edit" />
                            </Layout>
                        </ProtectedRoute>
                    }
                />

                {/* ITEMS */}
                <Route
                    path="/items"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <ItemList />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/items/create"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <CreateItem />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/items/edit/:id"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <EditItem />
                            </Layout>
                        </ProtectedRoute>
                    }
                />

                {/* SUPPLIERS */}
                <Route
                    path="/suppliers"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <SupplierList />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/suppliers/create"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <CreateSupplier />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/suppliers/edit/:id"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <EditSupplier />
                            </Layout>
                        </ProtectedRoute>
                    }
                />

                {/* GRN Routes */}
                <Route
                    path="/grn"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <GrnList />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/grn/create"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <CreateGrn />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/grn/edit/:id"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <EditGrn />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/grn/entries"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <GrnEntryForm />
                            </Layout>
                        </ProtectedRoute>
                    }
                />

                {/* CUSTOMERS LOANS & SALES */}
                <Route
                    path="/customers-loans"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <LoanManager />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/customers-loans/report"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <LoanReportView />
                            </Layout>
                        </ProtectedRoute>
                    }
                />

                {/* ⚠️ SALES ENTRY - Pass ALL required props */}
                <Route
                    path="/sales"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <SalesEntry 
                                    printMode={printMode} 
                                    setPrintMode={setPrintMode}
                                    billSize={billSize}
                                    handleBillSizeChange={handleBillSizeChange}
                                />
                            </Layout>
                        </ProtectedRoute>
                    }
                />

                {/* REPORTING & COMMISSIONS */}
                <Route
                    path="/commissions"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <CommissionPage />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/supplierreport"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <SupplierReport />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/suppliermodal"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <SupplierDetailsModal />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/supplier-profit"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <SupplierProfitReport />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/financial-report"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <FinancialReport />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/loan-report"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <LoanReportManager />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                <Route 
                    path="/reports/supplier" 
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <SupplierReport2 />
                            </Layout>
                        </ProtectedRoute>
                    } 
                />
                <Route 
                    path="/reports/printed-sales" 
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <PrintedSalesReport />
                            </Layout>
                        </ProtectedRoute>
                    } 
                />
                <Route
                    path="/reports/newsales"
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <SalesReport />
                            </Layout>
                        </ProtectedRoute>
                    }
                />
                
                {/* Public Routes - No Layout Needed */}
                <Route path="/view-bill/:token" element={<PublicBill />} />
                <Route path="/suppliers/dobreport" element={<SupplierdobReport />} />
                <Route path="/view-supplier-bill/:token" element={<ViewSupplierBill />} />
                
                {/* Protected Routes with Layout */}
                <Route 
                    path="/farmer-loans" 
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <FarmerLoanManager />
                            </Layout>
                        </ProtectedRoute>
                    } 
                />
                <Route 
                    path="/suppliers/printed-report" 
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <SupplierReportPrinted />
                            </Layout>
                        </ProtectedRoute>
                    } 
                />
                <Route 
                    path="/supplier-loan-report" 
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <SupplierLoanReport />
                            </Layout>
                        </ProtectedRoute>
                    } 
                />
                <Route 
                    path="/supplier-finalreport" 
                    element={
                        <ProtectedRoute>
                            <Layout 
                                billSize={billSize} 
                                handleBillSizeChange={handleBillSizeChange}
                                printMode={printMode}
                                setPrintMode={setPrintMode}
                            >
                                <SupplierFinalReport />
                            </Layout>
                        </ProtectedRoute>
                    } 
                />

                {/* ❌ Fallback route: Redirect all unknown paths to the main dashboard */}
                <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </Suspense>
        </BrowserRouter>
    );
}