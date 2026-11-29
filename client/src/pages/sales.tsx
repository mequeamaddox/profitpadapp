import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuthContext } from "@/context/auth-context";
import { useToast } from "@/hooks/use-toast";
import { isUnauthorizedError } from "@/lib/authUtils";
import { apiRequest } from "@/lib/queryClient";
import Sidebar from "@/components/layout/sidebar";
import Header from "@/components/layout/header";
import SalesForm from "@/components/forms/sales-form";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Plus, Edit, Trash2, Download, Undo2, FileUp } from "lucide-react";
import ReturnDialog from "@/components/sales/return-dialog";
import { downloadCsv } from "@/lib/csv";
import MarketplaceImport from "@/components/sales/marketplace-import";
import type { SalesRecord } from "@shared/schema";

export default function Sales() {
  const { toast } = useToast();
  const { user, isLoading } = useAuthContext();
  const isAuthenticated = !!user;
  const [, setLocation] = useLocation();

  const queryClient = useQueryClient();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<SalesRecord | null>(null);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const editId = urlParams.get("edit");
    if (editId) {
      setIsFormOpen(true);
    }
  }, []);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      toast({
        title: "Unauthorized",
        description: "Please log in to continue.",
        variant: "destructive",
      });

      setTimeout(() => {
        setLocation("/login");
      }, 500);
    }
  }, [isAuthenticated, isLoading, toast, setLocation]);

  const [returningSale, setReturningSale] = useState<SalesRecord | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const { data: sales = [], isLoading: salesLoading } = useQuery<SalesRecord[]>({
    queryKey: ["/api/sales"],
    enabled: isAuthenticated,
  });

  useEffect(() => {
    if (sales.length > 0) {
      const urlParams = new URLSearchParams(window.location.search);
      const editId = urlParams.get("edit");
      if (editId) {
        const saleToEdit = sales.find((sale) => sale.id === editId);
        if (saleToEdit) {
          setEditingSale(saleToEdit);
        }
        window.history.replaceState({}, "", window.location.pathname);
      }
    }
  }, [sales]);

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await apiRequest("DELETE", `/api/sales/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sales"] });
      queryClient.invalidateQueries({ queryKey: ["/api/dashboard"] });
      toast({
        title: "Success",
        description: "Sale deleted successfully",
      });
    },
    onError: (error) => {
      if (isUnauthorizedError(error)) {
        toast({
          title: "Unauthorized",
          description: "Please log in again.",
          variant: "destructive",
        });
        setTimeout(() => {
          setLocation("/login");
        }, 500);
        return;
      }

      toast({
        title: "Error",
        description: "Failed to delete sale",
        variant: "destructive",
      });
    },
  });

  const handleEdit = (sale: SalesRecord) => {
    setEditingSale(sale);
    setIsFormOpen(true);
  };

  const handleFormClose = () => {
    setIsFormOpen(false);
    setEditingSale(null);
  };

  const exportSales = () => {
    const d = (v: unknown) => (v ? new Date(v as string).toISOString().slice(0, 10) : "");
    downloadCsv(`profitpad-sales-${new Date().toISOString().slice(0, 10)}.csv`, [
      ["Date sold", "Item", "Platform", "Sale price", "Item cost", "Platform fee", "Shipping", "Other fees", "Profit", "Returned", "Original sale price", "Notes"],
      ...sales.map((s) => [
        d(s.saleDate),
        s.itemTitle,
        s.platform ?? "",
        s.salePrice,
        s.purchasePrice ?? "0.00",
        s.platformFee ?? "0.00",
        s.shippingCost ?? "0.00",
        s.otherFees ?? "0.00",
        s.profit,
        s.returnedAt ? d(s.returnedAt) : "",
        s.returnedSalePrice ?? "",
        s.notes ?? "",
      ]),
    ]);
  };

  const formatSigned = (n: number) => (n < 0 ? "-" : "") + "$" + Math.abs(n).toFixed(2);

  const calculateProfit = (sale: SalesRecord) => {
    // A return's loss is stored in otherFees/profit
    if (sale.returnedAt) return parseFloat(sale.profit || "0");
    const salePrice = parseFloat(sale.salePrice || "0");
    const platformFee = parseFloat(sale.platformFee || "0");
    const shippingCost = parseFloat(sale.shippingCost || "0");

    const netRevenue = salePrice - platformFee - shippingCost;
    return netRevenue;
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-pulse text-slate-600">Loading...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  return (
    <div className="flex h-screen bg-slate-50">
      <Sidebar />
      <main className="flex-1 flex flex-col overflow-hidden">
        <Header
          title="Sales"
          subtitle="Track and manage your sales transactions."
        />

        <div
          className="flex-1 overflow-y-auto p-4 md:p-6"
          style={{ paddingBottom: "150px" }}
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                <FileUp className="h-4 w-4 md:mr-2" />
                <span>Import eBay / Amazon</span>
              </Button>
              <Button variant="outline" size="sm" onClick={exportSales} disabled={sales.length === 0}>
                <Download className="h-4 w-4 md:mr-2" />
                <span className="hidden md:inline">Export CSV</span>
              </Button>
            </div>

            <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
              <DialogTrigger asChild>
                <Button onClick={() => setEditingSale(null)} className="shrink-0">
                  <Plus className="h-4 w-4 md:mr-2" />
                  <span className="hidden md:inline">Record Sale</span>
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto mx-4 md:mx-auto">
                <DialogHeader>
                  <DialogTitle>
                    {editingSale ? "Edit Sale" : "Record New Sale"}
                  </DialogTitle>
                </DialogHeader>
                <SalesForm sale={editingSale} onSuccess={handleFormClose} />
              </DialogContent>
            </Dialog>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium text-slate-600">
                  Total Sales
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  $
                  {sales
                    .reduce(
                      (sum: number, sale: SalesRecord) =>
                        sum + parseFloat(sale.salePrice || "0"),
                      0,
                    )
                    .toFixed(2)}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium text-slate-600">
                  Net Revenue
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {formatSigned(
                    sales.reduce((sum: number, sale: SalesRecord) => sum + calculateProfit(sale), 0),
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium text-slate-600">
                  Items Sold
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{sales.filter((s) => !s.returnedAt).length}</div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Sales Records</CardTitle>
              <CardDescription>{sales.length} sales found</CardDescription>
            </CardHeader>
            <CardContent>
              {salesLoading ? (
                <div className="text-center py-8">Loading sales...</div>
              ) : sales.length === 0 ? (
                <div className="text-center py-8 text-slate-500">
                  No sales records found. Record your first sale to get started.
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date Sold</TableHead>
                      <TableHead>Item</TableHead>
                      <TableHead>Platform</TableHead>
                      <TableHead>Sale Price</TableHead>
                      <TableHead>Fees</TableHead>
                      <TableHead>Shipping</TableHead>
                      <TableHead>Net Revenue</TableHead>
                      <TableHead>Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sales.map((sale: SalesRecord) => (
                      <TableRow key={sale.id}>
                        <TableCell>
                          {sale.saleDate
                            ? new Date(sale.saleDate).toLocaleDateString()
                            : "N/A"}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{sale.itemTitle}</div>
                          {sale.returnedAt && (
                            <Badge variant="outline" className="mt-1 border-rose-200 bg-rose-50 text-rose-700">
                              Returned · was ${sale.returnedSalePrice}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{sale.platform || "-"}</Badge>
                        </TableCell>
                        <TableCell>${sale.salePrice}</TableCell>
                        <TableCell>${sale.platformFee || "0.00"}</TableCell>
                        <TableCell>${sale.shippingCost || "0.00"}</TableCell>
                        <TableCell className={`font-semibold ${calculateProfit(sale) < 0 ? "text-rose-700" : ""}`}>
                          {calculateProfit(sale) < 0 ? "-" : ""}${Math.abs(calculateProfit(sale)).toFixed(2)}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center space-x-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEdit(sale)}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            {!sale.returnedAt && (
                              <Button
                                variant="ghost"
                                size="sm"
                                title="Mark as returned"
                                aria-label="Mark as returned"
                                onClick={() => setReturningSale(sale)}
                              >
                                <Undo2 className="h-4 w-4" />
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => deleteMutation.mutate(sale.id)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
      <ReturnDialog sale={returningSale} onClose={() => setReturningSale(null)} />
      <MarketplaceImport open={importOpen} onOpenChange={setImportOpen} />
    </div>
  );
}