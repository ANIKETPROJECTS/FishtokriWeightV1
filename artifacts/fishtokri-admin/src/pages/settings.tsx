import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, EyeOff, Save, ShieldCheck, Trash2, Upload } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_INVOICE_HEADER, type InvoiceHeaderSettings } from "@/lib/invoice-header";

type WeighingMode = "manual" | "automated";
type PaymentQrSettings = { configured: boolean; cropZoom: number; cropPositionY: number };
const DEFAULT_PAYMENT_QR: PaymentQrSettings = { configured: false, cropZoom: 1.48, cropPositionY: 25 };

type Settings = {
  name: string;
  email: string;
  hub: { id: string; name: string; location: string; superHubName: string } | null;
  invoiceHeader: InvoiceHeaderSettings;
  weighingMode: WeighingMode;
  paymentQr: PaymentQrSettings;
};

function getToken() {
  return localStorage.getItem("fishtokri_token") || "";
}

function getBase() {
  return import.meta.env.BASE_URL?.replace(/\/$/, "") || "";
}

async function api(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  headers.set("Authorization", `Bearer ${getToken()}`);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${getBase()}${path}`, {
    ...options,
    headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.message || "Request failed");
  return data;
}

function PasswordInput({
  value,
  onChange,
  placeholder,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        type={visible ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className="pr-10"
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-[#1A56DB]"
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
      </button>
    </div>
  );
}

export default function SettingsPage() {
  const { toast } = useToast();
  const headerSlot = document.getElementById("page-header-slot");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [form, setForm] = useState({
    hubName: "",
    name: "",
    email: "",
    currentPassword: "",
    newPassword: "",
    invoiceHeader: { ...DEFAULT_INVOICE_HEADER },
    weighingMode: "manual" as WeighingMode,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [paymentQr, setPaymentQr] = useState<PaymentQrSettings>(DEFAULT_PAYMENT_QR);
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [qrFilePreviewUrl, setQrFilePreviewUrl] = useState("");
  const [savingQr, setSavingQr] = useState(false);
  const [qrInputKey, setQrInputKey] = useState(0);

  useEffect(() => {
    if (!qrFile) {
      setQrFilePreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(qrFile);
    setQrFilePreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [qrFile]);

  useEffect(() => {
    api("/api/auth/master-admin/settings")
      .then((data) => {
        const next = data.settings as Settings;
        setSettings(next);
        setPaymentQr({ ...DEFAULT_PAYMENT_QR, ...(next.paymentQr || {}) });
        setForm((current) => ({
          ...current,
          hubName: next.hub?.name || "",
          name: next.name || "",
          email: next.email || "",
          invoiceHeader: { ...DEFAULT_INVOICE_HEADER, ...(next.invoiceHeader || {}) },
          weighingMode: next.weighingMode === "automated" ? "automated" : "manual",
        }));
      })
      .catch((error) => toast({ title: "Could not load Hub Settings", description: error.message, variant: "destructive" }))
      .finally(() => setLoading(false));
  }, [toast]);

  const update = (field: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const updateWeighingMode = (weighingMode: WeighingMode) => {
    setForm((current) => ({ ...current, weighingMode }));
  };

  const updateInvoiceHeader = (field: keyof InvoiceHeaderSettings, value: string) => {
    setForm((current) => ({
      ...current,
      invoiceHeader: { ...current.invoiceHeader, [field]: value },
    }));
  };

  const savePaymentQr = async () => {
    setSavingQr(true);
    try {
      let data: any;
      if (qrFile) {
        const body = new FormData();
        body.append("image", qrFile);
        body.append("cropZoom", String(paymentQr.cropZoom));
        body.append("cropPositionY", String(paymentQr.cropPositionY));
        data = await api("/api/auth/master-admin/payment-qr", { method: "POST", body });
      } else {
        data = await api("/api/auth/master-admin/payment-qr", {
          method: "PUT",
          body: JSON.stringify({ cropZoom: paymentQr.cropZoom, cropPositionY: paymentQr.cropPositionY }),
        });
      }
      setPaymentQr({ ...DEFAULT_PAYMENT_QR, ...(data.paymentQr || {}) });
      setQrFile(null);
      setQrInputKey((current) => current + 1);
      toast({ title: "Payment QR saved", description: "The customer display will use this QR for UPI payments." });
    } catch (error: any) {
      toast({ title: "Could not save payment QR", description: error.message, variant: "destructive" });
    } finally {
      setSavingQr(false);
    }
  };

  const removePaymentQr = async () => {
    if (!window.confirm("Remove the saved UPI QR? POS UPI payments will stop until you upload another one.")) return;
    setSavingQr(true);
    try {
      const data = await api("/api/auth/master-admin/payment-qr", { method: "DELETE" });
      setPaymentQr({ ...DEFAULT_PAYMENT_QR, ...(data.paymentQr || {}) });
      setQrFile(null);
      setQrInputKey((current) => current + 1);
      toast({ title: "Payment QR removed", description: "Upload a QR before accepting UPI payments in POS." });
    } catch (error: any) {
      toast({ title: "Could not remove payment QR", description: error.message, variant: "destructive" });
    } finally {
      setSavingQr(false);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const data = await api("/api/auth/master-admin/settings", {
        method: "PUT",
        body: JSON.stringify(form),
      });
      setSettings(data.settings);
      setForm((current) => ({ ...current, currentPassword: "", newPassword: "" }));
      if (data.token) localStorage.setItem("fishtokri_token", data.token);
      if (data.admin) localStorage.setItem("fishtokri_admin", JSON.stringify(data.admin));
      toast({ title: "Hub Settings saved", description: "Your hub and login details were updated." });
    } catch (error: any) {
      toast({ title: "Could not save Hub Settings", description: error.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {headerSlot && createPortal(
        <div className="min-w-0">
          <h1 className="text-sm font-bold text-white leading-tight">Hub Settings</h1>
          <p className="text-[11px] text-white/75 leading-tight hidden sm:block">Hub identity, POS weighing and access</p>
        </div>,
        headerSlot,
      )}

      <div>
        <h2 className="text-2xl font-bold text-[#162B4D]">Hub Settings</h2>
        <p className="text-gray-500 text-sm mt-1">Manage hub identity, POS weighing, invoice details and admin access.</p>
      </div>

      {loading ? (
        <div className="rounded-xl border border-gray-100 bg-white p-8 text-sm text-gray-500">Loading Hub Settings…</div>
      ) : (
        <form onSubmit={save} className="rounded-xl border border-gray-100 bg-white shadow-sm p-6 space-y-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#1A56DB] flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-[#162B4D]">Hub identity and login details</h3>
              <p className="text-sm text-gray-500">Enter your current password to save. The stored password is protected and cannot be displayed; use the new-password field to change it.</p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Hub name</Label>
              <Input value={form.hubName} onChange={(e) => update("hubName", e.target.value)} disabled={saving} />
              <p className="text-xs text-gray-400">Updates the active hub label without changing its stored data.</p>
            </div>
            <div className="space-y-1.5">
              <Label>Admin name</Label>
              <Input value={form.name} onChange={(e) => update("name", e.target.value)} disabled={saving} />
            </div>
            <div className="space-y-1.5">
              <Label>Login email</Label>
              <Input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} disabled={saving} />
            </div>
            <div className="space-y-1.5">
              <Label>Current password</Label>
              <PasswordInput
                value={form.currentPassword}
                onChange={(value) => update("currentPassword", value)}
                placeholder="Enter current password"
                disabled={saving}
              />
            </div>
            <div className="space-y-1.5">
              <Label>New password</Label>
              <PasswordInput
                value={form.newPassword}
                onChange={(value) => update("newPassword", value)}
                placeholder="Leave blank to keep it unchanged"
                disabled={saving}
              />
              <p className="text-xs text-gray-400">Use at least 8 characters. The eye icon only reveals what you typed.</p>
            </div>
          </div>

          <div className="border-t border-gray-100 pt-5">
            <fieldset>
              <legend className="font-semibold text-[#162B4D]">POS weighing mode</legend>
              <p className="mt-1 text-sm text-gray-500">Choose how the POS handles products sold by weight.</p>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${form.weighingMode === "manual" ? "border-[#1A56DB] bg-blue-50" : "border-gray-200 bg-white hover:border-[#1A56DB]/50"}`}>
                  <input
                    type="radio"
                    name="weighingMode"
                    value="manual"
                    checked={form.weighingMode === "manual"}
                    onChange={() => updateWeighingMode("manual")}
                    disabled={saving}
                    className="mt-1 accent-[#1A56DB]"
                    data-testid="radio-weighing-mode-manual"
                  />
                  <span>
                    <span className="block font-semibold text-[#162B4D]">Manual weight entry</span>
                    <span className="mt-1 block text-sm text-gray-600">Show the POS weighing panel with kilogram and gram inputs.</span>
                  </span>
                </label>
                <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${form.weighingMode === "automated" ? "border-[#1A56DB] bg-blue-50" : "border-gray-200 bg-white hover:border-[#1A56DB]/50"}`}>
                  <input
                    type="radio"
                    name="weighingMode"
                    value="automated"
                    checked={form.weighingMode === "automated"}
                    onChange={() => updateWeighingMode("automated")}
                    disabled={saving}
                    className="mt-1 accent-[#1A56DB]"
                    data-testid="radio-weighing-mode-automated"
                  />
                  <span>
                    <span className="block font-semibold text-[#162B4D]">Automated machine</span>
                    <span className="mt-1 block text-sm text-gray-600">Hide manual weight inputs. The POS will show a connect-machine notice; machine integration is not active yet.</span>
                  </span>
                </label>
              </div>
            </fieldset>
          </div>

          <div className="border-t border-gray-100 pt-5 space-y-4">
            <div>
              <h3 className="font-semibold text-[#162B4D]">Invoice header details</h3>
              <p className="text-sm text-gray-500 mt-1">These details appear on the invoice preview and printed customer invoice. The contact number is also used in the invoice footer.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Business / company name</Label>
                <Input value={form.invoiceHeader.companyName} onChange={(e) => updateInvoiceHeader("companyName", e.target.value)} disabled={saving} required />
              </div>
              <div className="space-y-1.5">
                <Label>Address</Label>
                <Input value={form.invoiceHeader.address} onChange={(e) => updateInvoiceHeader("address", e.target.value)} disabled={saving} />
              </div>
              <div className="space-y-1.5">
                <Label>Contact number</Label>
                <Input value={form.invoiceHeader.phone} onChange={(e) => updateInvoiceHeader("phone", e.target.value)} disabled={saving} />
              </div>
              <div className="space-y-1.5">
                <Label>GST number</Label>
                <Input value={form.invoiceHeader.gstNumber} onChange={(e) => updateInvoiceHeader("gstNumber", e.target.value)} disabled={saving} />
              </div>
              <div className="space-y-1.5">
                <Label>FSSAI number</Label>
                <Input value={form.invoiceHeader.fssaiNumber} onChange={(e) => updateInvoiceHeader("fssaiNumber", e.target.value)} disabled={saving} />
              </div>
            </div>
          </div>

          <section className="border-t border-gray-100 pt-5 space-y-4" aria-labelledby="payment-qr-heading" data-testid="section-payment-qr">
            <div>
              <h3 id="payment-qr-heading" className="font-semibold text-[#162B4D]">Customer display UPI QR</h3>
              <p className="text-sm text-gray-500 mt-1">
                Upload the static UPI QR for POS payments. Adjust the crop to show only the scannable code; the cashier confirms payment after checking the UPI app.
              </p>
              <p className="text-xs text-amber-700 mt-1">
                The customer’s UPI app may still show the bank-verified recipient name encoded in the QR.
              </p>
            </div>

            <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_220px] items-start">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="payment-qr-file">Upload QR image</Label>
                  <Input
                    key={qrInputKey}
                    id="payment-qr-file"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={savingQr}
                    onChange={(event) => {
                      const file = event.target.files?.[0] || null;
                      if (file && !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
                        toast({ title: "Unsupported image", description: "Choose a PNG, JPG, or WebP image.", variant: "destructive" });
                        event.target.value = "";
                        return;
                      }
                      setQrFile(file);
                      if (file) {
                        const preview = new Image();
                        const temporaryUrl = URL.createObjectURL(file);
                        preview.onload = () => {
                          const portraitScreenshot = preview.naturalHeight / Math.max(1, preview.naturalWidth) > 1.15;
                          setPaymentQr((current) => ({
                            ...current,
                            cropZoom: portraitScreenshot ? 1.48 : 1,
                            cropPositionY: portraitScreenshot ? 25 : 50,
                          }));
                          URL.revokeObjectURL(temporaryUrl);
                        };
                        preview.onerror = () => URL.revokeObjectURL(temporaryUrl);
                        preview.src = temporaryUrl;
                      }
                    }}
                    data-testid="input-payment-qr"
                  />
                  <p className="text-xs text-gray-400">PNG, JPG, or WebP; maximum 5 MB.</p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <Label htmlFor="payment-qr-zoom">Crop zoom</Label>
                    <span className="text-gray-500">{paymentQr.cropZoom.toFixed(2)}×</span>
                  </div>
                  <input
                    id="payment-qr-zoom"
                    type="range"
                    min="1"
                    max="2.5"
                    step="0.05"
                    value={paymentQr.cropZoom}
                    onChange={(event) => setPaymentQr((current) => ({ ...current, cropZoom: Number(event.target.value) }))}
                    disabled={savingQr || (!qrFile && !paymentQr.configured)}
                    className="w-full accent-[#1A56DB]"
                    data-testid="range-payment-qr-zoom"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <Label htmlFor="payment-qr-position">Move crop up or down</Label>
                    <span className="text-gray-500">{paymentQr.cropPositionY}%</span>
                  </div>
                  <input
                    id="payment-qr-position"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={paymentQr.cropPositionY}
                    onChange={(event) => setPaymentQr((current) => ({ ...current, cropPositionY: Number(event.target.value) }))}
                    disabled={savingQr || (!qrFile && !paymentQr.configured)}
                    className="w-full accent-[#1A56DB]"
                    data-testid="range-payment-qr-position"
                  />
                  <p className="text-xs text-gray-400">Keep the entire square code and its white border inside the preview.</p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium text-[#162B4D]">Customer-screen preview</p>
                {(qrFilePreviewUrl || paymentQr.configured) ? (
                  <div
                    className="aspect-square w-full overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm"
                    role="img"
                    aria-label="Preview of the cropped UPI QR"
                    style={{
                      backgroundImage: `url("${qrFilePreviewUrl || `${getBase()}/api/customer-display/payment-qr-image`}")`,
                      backgroundRepeat: "no-repeat",
                      backgroundSize: `${paymentQr.cropZoom * 100}% auto`,
                      backgroundPosition: `center ${paymentQr.cropPositionY}%`,
                    }}
                    data-testid="preview-payment-qr"
                  />
                ) : (
                  <div className="aspect-square w-full rounded-xl border border-dashed border-gray-300 bg-gray-50 grid place-items-center p-5 text-center text-sm text-gray-400">
                    Upload a QR image to preview it here.
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-gray-500">
                {paymentQr.configured ? "A saved UPI QR is active for POS." : "No UPI QR is saved yet."}
              </p>
              <div className="flex gap-2">
                {paymentQr.configured && (
                  <Button type="button" variant="outline" onClick={removePaymentQr} disabled={savingQr} data-testid="button-remove-payment-qr">
                    <Trash2 className="mr-2 h-4 w-4" /> Remove QR
                  </Button>
                )}
                <Button
                  type="button"
                  onClick={savePaymentQr}
                  disabled={savingQr || (!qrFile && !paymentQr.configured)}
                  className="bg-[#1A56DB] hover:bg-[#1447B4]"
                  data-testid="button-save-payment-qr"
                >
                  <Upload className="mr-2 h-4 w-4" /> {savingQr ? "Saving…" : qrFile ? "Upload and save QR" : "Save QR display"}
                </Button>
              </div>
            </div>
          </section>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving} className="bg-[#1A56DB] hover:bg-[#1447B4]">
              <Save className="w-4 h-4 mr-2" /> {saving ? "Saving…" : "Save Hub Settings"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}