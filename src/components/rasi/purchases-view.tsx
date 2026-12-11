import { useState, useMemo } from "react";
import { Plus, Search, Download, Eye, IndianRupee, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { recordPurchasePayment, deletePurchase } from "@/lib/rasi-data";
import type { Tables } from "@/integrations/supabase/types";

type Purchase = Tables<"purchases"> & {
  paid_date?: string | null;
  payments?: { id?: string; payment_method: string; amount: number; payment_date?: string; reference_number?: string }[];
  suppliers?: { supplier_name: string; phone: string; gstin?: string; address?: string } | null;
  purchase_items?: Tables<"purchase_items">[];
  purchase_payments?: Tables<"purchase_payments">[];
};

interface PurchasesViewProps {
  purchases: Purchase[];
  products?: Tables<"products">[];
  search: string;
  loading: boolean;
  selectedPurchase: string | null;
  has: (permission: string) => boolean;
  onSelect: (purchaseId: string | null) => void;
  onCreate: () => void;
  onExport: () => void;
  onRefresh?: () => void;
}

export function PurchasesView({
  purchases,
  products = [],
  search: externalSearch,
  loading,
  selectedPurchase,
  has,
  onSelect,
  onCreate,
  onExport,
  onRefresh,
}: PurchasesViewProps) {
  const [localSearch, setLocalSearch] = useState("");
  const [detailPurchase, setDetailPurchase] = useState<Purchase | null>(null);
  const [payModalPurchase, setPayModalPurchase] = useState<Purchase | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payMethod, setPayMethod] = useState<"cash" | "upi" | "bank_transfer" | "card">("cash");
  const [payRef, setPayRef] = useState("");
  const [editInvRef, setEditInvRef] = useState("");
  const [savingPay, setSavingPay] = useState(false);
  const [deleteConfirmPurchase, setDeleteConfirmPurchase] = useState<Purchase | null>(null);
  const [deletingPurchase, setDeletingPurchase] = useState(false);

  const openPayModal = (purchase: Purchase) => {
    const due = Math.max(0, Number(purchase.balance_due || 0));
    setPayModalPurchase(purchase);
    setPayAmount(due > 0 ? due.toFixed(2) : "0");
    setPayDate(purchase.paid_date ? String(purchase.paid_date).slice(0, 10) : new Date().toISOString().slice(0, 10));
    setPayMethod("cash");
    setPayRef("");
    setEditInvRef(purchase.supplier_reference || "");
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalPurchase) return;
    const amt = Number(payAmount || 0);
    if (amt < 0 || Number.isNaN(amt)) {
      toast.error("Enter a valid payment amount.");
      return;
    }
    setSavingPay(true);
    try {
      await recordPurchasePayment({
        purchaseId: payModalPurchase.id,
        amount: amt,
        paymentMethod: payMethod,
        paidDate: payDate,
        referenceNumber: payRef,
        supplierReference: editInvRef,
      });
      toast.success(
        amt > 0
          ? `Recorded supplier payment of ₹${amt.toFixed(2)} on ${payDate}.`
          : "Purchase bill updated."
      );
      setPayModalPurchase(null);
      onRefresh?.();
    } catch (err: any) {
      toast.error(err?.message || "Failed to record supplier payment.");
    } finally {
      setSavingPay(false);
    }
  };

  const query = (localSearch || externalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return purchases.filter((p) => {
      if (!query) return true;
      return (
        p.suppliers?.supplier_name?.toLowerCase().includes(query) ||
        p.supplier_reference?.toLowerCase().includes(query) ||
        p.purchase_date.includes(query)
      );
    });
  }, [purchases, query]);

  const totalPurchased = useMemo(() => purchases.reduce((sum, p) => sum + Number(p.total_amount), 0), [purchases]);
  const totalPayables = useMemo(() => purchases.reduce((sum, p) => sum + Number(p.balance_due), 0), [purchases]);

  return (
    <div className="space-y-4">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border bg-card p-3 shadow-xs">
          <p className="text-[11px] font-medium text-muted-foreground uppercase">Total Purchase Bills</p>
          <p className="mt-1 text-xl font-black text-foreground">{purchases.length}</p>
        </div>
        <div className="rounded-lg border bg-card p-3 shadow-xs">
          <p className="text-[11px] font-medium text-muted-foreground uppercase">Total Invoiced Goods</p>
          <p className="mt-1 text-xl font-black text-primary">₹{totalPurchased.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
        </div>
        <div className="rounded-lg border bg-card p-3 shadow-xs">
          <p className="text-[11px] font-medium text-muted-foreground uppercase">Pending Supplier Payables</p>
          <p className="mt-1 text-xl font-black text-rose-600">₹{totalPayables.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
        </div>
      </div>

      {/* Top Filter & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-3 shadow-xs">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Search supplier, bill #..."
            className="h-8 pl-8 text-xs"
          />
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={onExport} className="h-8 text-xs gap-1.5">
            <Download className="size-3.5" /> Export CSV
          </Button>

          {has("purchases:create") && (
            <Button size="sm" onClick={onCreate} className="h-8 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground">
              <Plus className="size-3.5" /> Receive Goods / Bill
            </Button>
          )}
        </div>
      </div>

      {/* Purchases Table */}
      <div className="rounded-lg border bg-card shadow-xs overflow-hidden">
        <Table>
          <TableHeader className="bg-muted/50 text-[11px] font-bold uppercase tracking-wider">
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Supplier Name</TableHead>
              <TableHead>Supplier Inv #</TableHead>
              <TableHead className="text-center">Status</TableHead>
              <TableHead className="text-right">Total (₹)</TableHead>
              <TableHead className="text-right">Paid (₹)</TableHead>
              <TableHead className="text-right">Balance Due (₹)</TableHead>
              <TableHead className="text-right w-20">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="text-xs divide-y">
            {filtered.length > 0 ? (
              filtered.map((purchase) => {
                const total = Number(purchase.total_amount);
                const paid = Number(purchase.paid_amount);
                const due = Number(purchase.balance_due);
                const isPaid = due <= 0.01;

                const dateStr = new Date(purchase.purchase_date).toLocaleDateString("en-IN", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                });

                return (
                  <TableRow key={purchase.id} className="hover:bg-muted/30">
                    <TableCell className="font-mono text-muted-foreground whitespace-nowrap">{dateStr}</TableCell>
                    <TableCell>
                      <p className="font-semibold text-foreground">{purchase.suppliers?.supplier_name || "Unknown Supplier"}</p>
                      {purchase.suppliers?.phone && (
                        <p className="font-mono text-[10px] text-muted-foreground">{purchase.suppliers.phone}</p>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-[11px] text-foreground font-medium">
                      {purchase.supplier_reference || "—"}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="outline" className={`uppercase text-[9px] ${isPaid ? "text-emerald-700 bg-emerald-50 border-emerald-200" : "text-amber-700 bg-amber-50"}`}>
                        {isPaid ? "PAID" : "DUE"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-bold text-foreground">₹{total.toFixed(2)}</TableCell>
                    <TableCell className="text-right font-mono text-emerald-600">
                      <p>₹{paid.toFixed(2)}</p>
                      {paid > 0 && purchase.paid_date && (
                        <p className="text-[10px] text-muted-foreground">
                          Paid: {new Date(purchase.paid_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      <span className={due > 0 ? "text-rose-600 font-bold" : "text-muted-foreground"}>
                        {due > 0 ? `₹${due.toFixed(2)}` : "—"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {due > 0.01 && (
                          <Button
                            size="sm"
                            variant="outline"
                            title="Pay / Edit Supplier Bill"
                            className="h-7 text-xs gap-1 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                            onClick={() => openPayModal(purchase)}
                          >
                            <IndianRupee className="size-3" /> Pay / Edit
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          title="View Purchase Details"
                          className="size-7 text-muted-foreground hover:text-foreground"
                          onClick={() => setDetailPurchase(purchase)}
                        >
                          <Eye className="size-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Delete Purchase Bill"
                          className="size-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          onClick={() => setDeleteConfirmPurchase(purchase)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-xs text-muted-foreground">
                  {loading ? "Loading purchases..." : "No purchase bills recorded yet."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Purchase Detail Modal */}
      <Dialog open={detailPurchase !== null} onOpenChange={() => setDetailPurchase(null)}>
        <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Purchase Bill Details</DialogTitle>
          </DialogHeader>
          {detailPurchase && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-3">
                <div>
                  <p className="text-[10px] uppercase font-bold text-muted-foreground">Supplier</p>
                  <p className="font-bold text-sm text-foreground">{detailPurchase.suppliers?.supplier_name}</p>
                  <p className="text-muted-foreground">{detailPurchase.suppliers?.phone}</p>
                  <p className="text-muted-foreground">{detailPurchase.suppliers?.address}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] uppercase font-bold text-muted-foreground">Invoice Reference</p>
                  <p className="font-mono font-bold text-foreground">{detailPurchase.supplier_reference || "—"}</p>
                  <p className="text-muted-foreground">Date: {detailPurchase.purchase_date}</p>
                </div>
              </div>

              <div>
                <p className="font-bold uppercase text-[11px] text-muted-foreground mb-2">Received Line Items</p>
                <div className="rounded border overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-muted text-[10px] font-bold">
                      <tr>
                        <th className="p-2">Part Name</th>
                        <th className="p-2 text-center">Qty</th>
                        <th className="p-2 text-right">Cost (₹)</th>
                        <th className="p-2 text-right">Total (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y font-mono">
                      {(detailPurchase.purchase_items || []).map((item) => {
                        const prod = products.find((p) => p.id === item.product_id);
                        const partName = item.product_name || prod?.product_name || item.product_id || "Unknown Part";
                        const partSku = item.sku || prod?.sku || "";
                        const qty = Number(item.quantity || 0);
                        const unitCost = Number(item.unit_cost || 0);
                        const rawItem = item as typeof item & { total_amount?: number; gst_rate?: number };
                        const lineTotal = Number(
                          item.line_total ??
                          rawItem.total_amount ??
                          qty * unitCost * (1 + Number(rawItem.gst_rate ?? 18) / 100)
                        );
                        return (
                          <tr key={item.id}>
                            <td className="p-2 font-sans">
                              <p className="font-semibold text-foreground">{partName}</p>
                              {partSku && <p className="text-[10px] text-muted-foreground">{partSku}</p>}
                            </td>
                            <td className="p-2 text-center font-bold">{qty.toFixed(0)}</td>
                            <td className="p-2 text-right">₹{unitCost.toFixed(2)}</td>
                            <td className="p-2 text-right font-bold text-foreground">₹{lineTotal.toFixed(2)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-2 border-t pt-3">
                <div className="flex justify-between items-center font-bold">
                  <span>Total Purchase Invoiced:</span>
                  <span className="font-mono text-base text-primary">₹{Number(detailPurchase.total_amount).toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-emerald-700 font-semibold">
                  <span>
                    Paid Amount
                    {detailPurchase.paid_date
                      ? ` (Paid on ${new Date(detailPurchase.paid_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })})`
                      : ""}:
                  </span>
                  <span className="font-mono">₹{Number(detailPurchase.paid_amount || 0).toFixed(2)}</span>
                </div>
                {Number(detailPurchase.balance_due || 0) > 0.01 && (
                  <div className="flex justify-between items-center text-rose-600 font-bold">
                    <span>Balance Due:</span>
                    <span className="font-mono">₹{Number(detailPurchase.balance_due).toFixed(2)}</span>
                  </div>
                )}
                {((detailPurchase.payments && detailPurchase.payments.length > 0) ||
                  (detailPurchase.purchase_payments && detailPurchase.purchase_payments.length > 0)) && (
                    <div className="pt-2">
                      <p className="font-bold uppercase text-[10px] text-muted-foreground mb-1.5">Payment History</p>
                      <div className="rounded border divide-y text-[11px] bg-muted/20">
                        {(detailPurchase.payments || detailPurchase.purchase_payments || []).map((pay: any, i: number) => (
                          <div key={pay.id || i} className="flex items-center justify-between px-2.5 py-1.5">
                            <div>
                              <span className="font-semibold uppercase">{String(pay.payment_method || "cash").replace("_", " ")}</span>
                              {(pay.payment_date || detailPurchase.paid_date) && (
                                <span className="text-muted-foreground ml-2">
                                  · Paid Date: {new Date(pay.payment_date || detailPurchase.paid_date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                                </span>
                              )}
                              {pay.reference_number && <span className="text-muted-foreground ml-2">· Ref: {pay.reference_number}</span>}
                            </div>
                            <span className="font-mono font-bold text-emerald-700">₹{Number(pay.amount || 0).toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Pay / Edit Supplier Payment Modal */}
      <Dialog open={payModalPurchase !== null} onOpenChange={(open) => { if (!open) setPayModalPurchase(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Pay / Edit Purchase Bill</DialogTitle>
          </DialogHeader>
          {payModalPurchase && (
            <form onSubmit={(e) => void handleSavePayment(e)} className="space-y-3 text-xs">
              <div className="rounded-lg border bg-muted/30 p-3 space-y-1">
                <p className="font-bold text-sm text-foreground">{payModalPurchase.suppliers?.supplier_name || "Supplier"}</p>
                <div className="flex justify-between text-muted-foreground">
                  <span>Bill Total:</span>
                  <span className="font-mono font-bold text-foreground">₹{Number(payModalPurchase.total_amount).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-emerald-700">
                  <span>Already Paid:</span>
                  <span className="font-mono font-bold">₹{Number(payModalPurchase.paid_amount || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-rose-600 font-bold border-t pt-1">
                  <span>Balance Due:</span>
                  <span className="font-mono">₹{Number(payModalPurchase.balance_due || 0).toFixed(2)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Paid Amount (₹) *</label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="Amount"
                    required
                    className="h-8 text-xs font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Paid Date *</label>
                  <Input
                    type="date"
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    required
                    className="h-8 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Payment Mode</label>
                  <Select value={payMethod} onValueChange={(v) => setPayMethod(v as typeof payMethod)}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="upi">UPI / GPay / PhonePe</SelectItem>
                      <SelectItem value="bank_transfer">Bank Transfer / NEFT</SelectItem>
                      <SelectItem value="card">Card Payment</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold">Supplier Inv #</label>
                  <Input
                    value={editInvRef}
                    onChange={(e) => setEditInvRef(e.target.value)}
                    placeholder="e.g. INV-9821"
                    className="h-8 text-xs font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold">Payment Reference / UTR (Optional)</label>
                <Input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="UTR / Cheque / Receipt #"
                  className="h-8 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button type="button" variant="outline" size="sm" onClick={() => setPayModalPurchase(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={savingPay}>
                  {savingPay ? "Saving..." : "Save Payment"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Purchase Confirmation Dialog */}
      <Dialog open={deleteConfirmPurchase !== null} onOpenChange={(open) => { if (!open && !deletingPurchase) setDeleteConfirmPurchase(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Purchase Bill?</DialogTitle>
          </DialogHeader>
          {deleteConfirmPurchase && (
            <div className="space-y-4 text-xs">
              <p className="text-muted-foreground">
                Are you sure you want to delete the purchase bill from{" "}
                <strong className="text-foreground">{deleteConfirmPurchase.suppliers?.supplier_name || "Supplier"}</strong>{" "}
                (₹{Number(deleteConfirmPurchase.total_amount || 0).toFixed(2)})? Received stock and supplier balance will be adjusted.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button type="button" variant="outline" size="sm" disabled={deletingPurchase} onClick={() => setDeleteConfirmPurchase(null)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deletingPurchase}
                  onClick={async () => {
                    setDeletingPurchase(true);
                    try {
                      await deletePurchase(deleteConfirmPurchase.id);
                      toast.success("Purchase bill deleted.");
                      setDeleteConfirmPurchase(null);
                      onRefresh?.();
                    } catch (err: any) {
                      toast.error(err?.message || "Failed to delete purchase bill.");
                    } finally {
                      setDeletingPurchase(false);
                    }
                  }}
                >
                  {deletingPurchase ? "Deleting..." : "Delete"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
