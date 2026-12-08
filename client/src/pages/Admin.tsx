import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "wouter";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Archive,
  BadgeCheck,
  Boxes,
  CircleDollarSign,
  Gamepad2,
  LoaderCircle,
  LockKeyhole,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  Tags,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";

const formatMoney = (kobo: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(kobo / 100);

const emptyDraft = {
  title: "",
  shortDescription: "",
  description: "",
  categoryId: "",
  priceNaira: "",
  coverImageUrl: "",
  version: "",
  apkSizeBytes: "",
  androidMinVersion: "",
};

type DraftForm = typeof emptyDraft;

function errorMessage(error: { message: string } | null | undefined) {
  return error?.message || "The request could not be completed. Try again.";
}

export default function Admin() {
  const auth = trpc.accounts.ownerMe.useQuery(undefined, { retry: false });
  const isAdmin = auth.data?.role === "admin";
  const utils = trpc.useUtils();
  const summary = trpc.admin.summary.useQuery(undefined, { enabled: isAdmin });
  const categories = trpc.admin.listCategories.useQuery(undefined, {
    enabled: isAdmin,
  });
  const products = trpc.admin.listProducts.useQuery(undefined, {
    enabled: isAdmin,
  });

  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [draft, setDraft] = useState<DraftForm>(emptyDraft);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [telegramProof, setTelegramProof] = useState<{
    id: number;
    first_name: string;
    last_name?: string;
    username?: string;
    photo_url?: string;
    auth_date: number;
    hash: string;
  } | null>(null);
  const [ownerTelegramId, setOwnerTelegramId] = useState("8584486823");
  const [ownerPassword, setOwnerPassword] = useState("");

  useEffect(() => {
    const widget = document.getElementById("playnaija-telegram-login");
    const username = window.__MANUS_CONFIG__?.telegramBotUsername;
    if (!widget || !username) return;
    window.onPlayNaijaTelegramAuth = payload => setTelegramProof(payload);
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.setAttribute("data-telegram-login", username);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-userpic", "false");
    script.setAttribute("data-request-access", "write");
    script.setAttribute("data-onauth", "onPlayNaijaTelegramAuth(user)");
    widget.replaceChildren(script);
    return () => {
      script.remove();
      delete window.onPlayNaijaTelegramAuth;
    };
  }, []);

  const ownerLogin = trpc.accounts.ownerLogin.useMutation({
    onSuccess: async () => {
      setOwnerPassword("");
      toast.success("Owner identity verified.");
      await auth.refetch();
    },
    onError: error => toast.error(errorMessage(error)),
  });
  const logout = trpc.accounts.logout.useMutation({
    onSuccess: async () => {
      await auth.refetch();
      toast.success("Signed out.");
    },
    onError: error => toast.error(errorMessage(error)),
  });

  const refreshCatalog = async () => {
    await Promise.all([
      utils.admin.summary.invalidate(),
      utils.admin.listCategories.invalidate(),
      utils.admin.listProducts.invalidate(),
    ]);
  };

  const createCategory = trpc.admin.createCategory.useMutation({
    onSuccess: async () => {
      toast.success("Category added.");
      setCategoryName("");
      setCategoryDescription("");
      await refreshCatalog();
    },
    onError: error => toast.error(errorMessage(error)),
  });
  const updateCategory = trpc.admin.updateCategory.useMutation({
    onSuccess: async () => {
      toast.success("Category updated.");
      setEditingCategoryId(null);
      setCategoryName("");
      setCategoryDescription("");
      await refreshCatalog();
    },
    onError: error => toast.error(errorMessage(error)),
  });
  const deleteCategory = trpc.admin.deleteCategory.useMutation({
    onSuccess: async () => {
      toast.success("Category deleted.");
      await refreshCatalog();
    },
    onError: error => toast.error(errorMessage(error)),
  });
  const reorderCategories = trpc.admin.reorderCategories.useMutation({
    onSuccess: refreshCatalog,
    onError: error => toast.error(errorMessage(error)),
  });
  const createDraft = trpc.admin.createDraft.useMutation({
    onSuccess: async () => {
      toast.success("Draft saved. It is not available for purchase.");
      setDraft(emptyDraft);
      await refreshCatalog();
    },
    onError: error => toast.error(errorMessage(error)),
  });
  const updateDraft = trpc.admin.updateDraft.useMutation({
    onSuccess: async () => {
      toast.success("Draft updated.");
      setEditingProductId(null);
      setDraft(emptyDraft);
      await refreshCatalog();
    },
    onError: error => toast.error(errorMessage(error)),
  });
  const archiveProduct = trpc.admin.archiveProduct.useMutation({
    onSuccess: async () => {
      toast.success("Listing archived and marked unavailable.");
      await refreshCatalog();
    },
    onError: error => toast.error(errorMessage(error)),
  });

  const sortedCategories = useMemo(
    () => [...(categories.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [categories.data]
  );

  if (auth.isLoading) {
    return (
      <div className="admin-gate">
        <LoaderCircle className="spin" size={24} />
        <p>Checking administrator access…</p>
      </div>
    );
  }
  if (!auth.data) {
    return (
      <div className="admin-gate">
        <div className="admin-gate-mark"><LockKeyhole size={26} /></div>
        <div className="eyebrow muted-eyebrow">PLAYNAIJA CONTROL ROOM</div>
        <h1>Owner sign-in</h1>
        <p>Verify the authorized Telegram account and owner password. Customer accounts cannot access this workspace.</p>
        <div id="playnaija-telegram-login" aria-label="Telegram identity verification" />
        {window.__MANUS_CONFIG__?.telegramBotUsername ? (
          <p className="admin-form-note">{telegramProof ? `Telegram identity verified for ${telegramProof.username ? `@${telegramProof.username}` : telegramProof.first_name}.` : "Use Telegram's official sign-in button to prove account ownership."}</p>
        ) : (
          <p className="admin-form-note">Telegram sign-in is not configured yet. The owner must set the public bot username and register this website domain with BotFather.</p>
        )}
        <form className="admin-form" onSubmit={event => {
          event.preventDefault();
          if (!telegramProof) {
            toast.error("Complete Telegram identity verification first.");
            return;
          }
          ownerLogin.mutate({
            telegramId: ownerTelegramId.trim(),
            authData: telegramProof,
            password: ownerPassword,
          });
        }}>
          <label htmlFor="owner-telegram-id">Owner Telegram ID</label>
          <input id="owner-telegram-id" inputMode="numeric" autoComplete="off" value={ownerTelegramId} onChange={event => setOwnerTelegramId(event.target.value)} required />
          <label htmlFor="owner-password">Owner password</label>
          <input id="owner-password" type="password" autoComplete="current-password" value={ownerPassword} onChange={event => setOwnerPassword(event.target.value)} required maxLength={256} />
          <button className="button button-lime" type="submit" disabled={ownerLogin.isPending || !telegramProof || !ownerPassword}>
            {ownerLogin.isPending ? <LoaderCircle className="spin" size={16} /> : <LogIn size={16} />}
            {ownerLogin.isPending ? "Verifying…" : "Sign in as owner"}
          </button>
        </form>
        {auth.isError && <p className="admin-form-note" role="status">{auth.error.message.includes("Owner sign-in") ? "" : "Owner session not active. Verify your Telegram identity and password to continue."}</p>}
        <Link href="/" className="admin-back"><ArrowLeft size={15} /> Back to store</Link>
      </div>
    );
  }
  if (!isAdmin) {
    return (
      <div className="admin-gate">
        <div className="admin-gate-mark"><ShieldAlert size={26} /></div>
        <div className="eyebrow muted-eyebrow">ACCESS RESTRICTED</div>
        <h1>This account is not an administrator</h1>
        <p>Administrator permission is assigned server-side. Your account has not been granted access.</p>
        <Link href="/" className="button button-subtle">Return to storefront</Link>
      </div>
    );
  }

  const submitCategory = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const current = sortedCategories.find(category => category.id === editingCategoryId);
    if (current) {
      updateCategory.mutate({
        id: current.id,
        name: categoryName,
        description: categoryDescription || null,
        sortOrder: current.sortOrder,
        isActive: current.isActive,
      });
    } else {
      createCategory.mutate({
        name: categoryName,
        description: categoryDescription || null,
        sortOrder: sortedCategories.length + 1,
        isActive: true,
      });
    }
  };

  const moveCategory = (index: number, delta: -1 | 1) => {
    const next = [...sortedCategories];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    reorderCategories.mutate(next.map((category, sortOrder) => ({ id: category.id, sortOrder: sortOrder + 1 })));
  };

  const submitDraft = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/^\d+(?:\.\d{1,2})?$/.test(draft.priceNaira)) {
      toast.error("Enter a valid Naira price with no more than two decimal places.");
      return;
    }
    const priceKobo = Math.round(Number(draft.priceNaira) * 100);
    const size = draft.apkSizeBytes.trim() ? Number(draft.apkSizeBytes) : null;
    if (size !== null && (!Number.isSafeInteger(size) || size < 0)) {
      toast.error("APK size must be a whole number of bytes.");
      return;
    }
    const payload = {
      title: draft.title,
      shortDescription: draft.shortDescription || null,
      description: draft.description || null,
      categoryId: draft.categoryId ? Number(draft.categoryId) : null,
      priceKobo,
      coverImageUrl: draft.coverImageUrl || null,
      version: draft.version || null,
      apkSizeBytes: size,
      androidMinVersion: draft.androidMinVersion || null,
    };
    if (editingProductId) updateDraft.mutate({ id: editingProductId, ...payload });
    else createDraft.mutate(payload);
  };

  const beginEditProduct = (product: NonNullable<typeof products.data>[number]) => {
    setEditingProductId(product.id);
    setDraft({
      title: product.title,
      shortDescription: product.shortDescription ?? "",
      description: product.description ?? "",
      categoryId: product.categoryId ? String(product.categoryId) : "",
      priceNaira: (product.priceKobo / 100).toFixed(2),
      coverImageUrl: product.coverImageUrl ?? "",
      version: product.version ?? "",
      apkSizeBytes: product.apkSizeBytes == null ? "" : String(product.apkSizeBytes),
      androidMinVersion: product.androidMinVersion ?? "",
    });
  };

  return (
    <div className="admin-app">
      <header className="admin-header">
        <Link href="/" className="brand" aria-label="PlayNaija storefront">
          <span className="brand-mark"><Gamepad2 size={20} /></span>
          <span>play<span>naija</span><small>.admin</small></span>
        </Link>
        <div className="admin-header-right">
          <span className="admin-identity"><BadgeCheck size={15} /> {auth.data.name || "Authorized administrator"}</span>
          <button className="button button-subtle" onClick={() => logout.mutate()} disabled={logout.isPending}>
            <LogOut size={15} /> {logout.isPending ? "Signing out…" : "Sign out"}
          </button>
          <Link href="/" className="admin-store-link"><ArrowLeft size={15} /> Storefront</Link>
        </div>
      </header>

      <main className="admin-main">
        <div className="admin-page-heading">
          <div>
            <div className="eyebrow muted-eyebrow"><span className="eyebrow-line" /> OWNER-ONLY WORKSPACE</div>
            <h1>Control room</h1>
            <p>Real records only. Payment, file, and publishing actions stay locked until their verification gates exist.</p>
          </div>
          <button className="button button-subtle" onClick={() => void refreshCatalog()}>
            <RefreshCw size={15} /> Refresh records
          </button>
        </div>

        <section className="admin-notice" role="status">
          <LockKeyhole size={18} />
          <div><strong>Safe draft mode</strong><span>Paystack, private APK storage, authorization checks, and malware scanning are not configured. This console cannot publish or sell a listing.</span></div>
        </section>

        {summary.isError ? (
          <div className="admin-panel admin-error"><ShieldAlert size={18} /> Could not load dashboard records. <button onClick={() => void summary.refetch()}>Retry</button></div>
        ) : summary.isLoading ? (
          <div className="admin-loading"><LoaderCircle className="spin" size={20} /> Loading database totals…</div>
        ) : summary.data ? (
          <section className="admin-metrics" aria-label="Store metrics">
            <Metric icon={<CircleDollarSign size={18} />} label="Verified revenue" value={formatMoney(summary.data.totalRevenueKobo)} detail="Paid orders only" />
            <Metric icon={<CircleDollarSign size={18} />} label="Today (UTC)" value={formatMoney(summary.data.todayRevenueKobo)} detail="Verified paid orders" />
            <Metric icon={<Boxes size={18} />} label="Orders" value={String(summary.data.totalOrders)} detail={`${summary.data.pendingPayments} pending · ${summary.data.failedPayments} failed`} />
            <Metric icon={<Users size={18} />} label="Telegram customers" value={String(summary.data.totalCustomers)} detail="Server-verified identities" />
            <Metric icon={<Gamepad2 size={18} />} label="Game records" value={String(summary.data.totalGames)} detail={`${summary.data.publishedGames} published`} />
            <Metric icon={<Tags size={18} />} label="Categories" value={String(summary.data.totalCategories)} detail="Database-backed" />
          </section>
        ) : null}

        <div className="admin-work-grid">
          <section className="admin-panel">
            <div className="admin-panel-heading"><div><div className="eyebrow muted-eyebrow">CATALOG TAXONOMY</div><h2>Categories</h2></div><Tags size={19} /></div>
            <form className="admin-form category-form" onSubmit={submitCategory}>
              <label>Category name<input value={categoryName} onChange={event => setCategoryName(event.target.value)} maxLength={120} required placeholder="e.g. Puzzle Games" /></label>
              <label>Description <span className="optional-label">optional</span><input value={categoryDescription} onChange={event => setCategoryDescription(event.target.value)} maxLength={4000} placeholder="Short, factual description" /></label>
              <div className="admin-form-actions">
                <button className="button button-lime" disabled={createCategory.isPending || updateCategory.isPending}>
                  <Plus size={15} /> {editingCategoryId ? "Save category" : "Add category"}
                </button>
                {editingCategoryId && <button type="button" className="button button-subtle" onClick={() => { setEditingCategoryId(null); setCategoryName(""); setCategoryDescription(""); }}>Cancel</button>}
              </div>
            </form>
            {categories.isError ? <div className="admin-inline-error">Could not load categories. <button onClick={() => void categories.refetch()}>Retry</button></div> : categories.isLoading ? <div className="admin-loading"><LoaderCircle className="spin" size={18} /> Loading…</div> : sortedCategories.length ? (
              <div className="admin-category-list">
                {sortedCategories.map((category, index) => (
                  <div className="admin-category-row" key={category.id}>
                    <div className="admin-category-order">
                      <button aria-label={`Move ${category.name} up`} disabled={index === 0 || reorderCategories.isPending} onClick={() => moveCategory(index, -1)}><ArrowUp size={14} /></button>
                      <button aria-label={`Move ${category.name} down`} disabled={index === sortedCategories.length - 1 || reorderCategories.isPending} onClick={() => moveCategory(index, 1)}><ArrowDown size={14} /></button>
                    </div>
                    <div className="admin-category-copy"><strong>{category.name}</strong><span>{category.slug} · {category.isActive ? "Active" : "Hidden"}</span></div>
                    <button className="admin-icon-action" aria-label={`Edit ${category.name}`} onClick={() => { setEditingCategoryId(category.id); setCategoryName(category.name); setCategoryDescription(category.description ?? ""); }}><Pencil size={15} /></button>
                    <button className="admin-icon-action danger" aria-label={`Delete ${category.name}`} onClick={() => { if (window.confirm(`Delete “${category.name}”? Categories with products cannot be deleted.`)) deleteCategory.mutate({ id: category.id }); }}><Trash2 size={15} /></button>
                  </div>
                ))}
              </div>
            ) : <div className="admin-empty">No category records.</div>}
          </section>

          <section className="admin-panel">
            <div className="admin-panel-heading"><div><div className="eyebrow muted-eyebrow">PRODUCT RECORDS</div><h2>{editingProductId ? "Edit draft" : "New game draft"}</h2></div><Gamepad2 size={19} /></div>
            <form className="admin-form product-form" onSubmit={submitDraft}>
              <label>Game title<input value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} maxLength={255} required placeholder="Enter an authorized game title" /></label>
              <label>Short description<input value={draft.shortDescription} onChange={event => setDraft({ ...draft, shortDescription: event.target.value })} maxLength={500} placeholder="Fact-checked copy only" /></label>
              <label>Full description<textarea value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} maxLength={20000} rows={3} placeholder="Use trusted source material; do not infer specifications." /></label>
              <div className="admin-form-row">
                <label>Price in Naira<input type="number" min="0" step="0.01" value={draft.priceNaira} onChange={event => setDraft({ ...draft, priceNaira: event.target.value })} required placeholder="0.00" /></label>
                <label>Category<select value={draft.categoryId} onChange={event => setDraft({ ...draft, categoryId: event.target.value })}><option value="">No category</option>{sortedCategories.filter(category => category.isActive).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
              </div>
              <label>Cover image HTTPS URL<input type="url" value={draft.coverImageUrl} onChange={event => setDraft({ ...draft, coverImageUrl: event.target.value })} maxLength={2048} placeholder="Optional; use an authorized image" /></label>
              <div className="admin-form-row">
                <label>Game version<input value={draft.version} onChange={event => setDraft({ ...draft, version: event.target.value })} maxLength={64} /></label>
                <label>Minimum Android<input value={draft.androidMinVersion} onChange={event => setDraft({ ...draft, androidMinVersion: event.target.value })} maxLength={64} /></label>
              </div>
              <label>APK size (bytes)<input type="number" min="0" step="1" value={draft.apkSizeBytes} onChange={event => setDraft({ ...draft, apkSizeBytes: event.target.value })} placeholder="Only if verified" /></label>
              <div className="admin-form-actions">
                <button className="button button-lime" disabled={createDraft.isPending || updateDraft.isPending}>
                  {createDraft.isPending || updateDraft.isPending ? <LoaderCircle className="spin" size={16} /> : <Plus size={15} />}
                  {editingProductId ? "Save draft" : "Create draft"}
                </button>
                {editingProductId && <button type="button" className="button button-subtle" onClick={() => { setEditingProductId(null); setDraft(emptyDraft); }}>Cancel</button>}
              </div>
              <p className="admin-form-note"><LockKeyhole size={14} /> Drafts are unavailable to customers. Publishing needs authorized APK verification and malware scanning.</p>
            </form>
          </section>
        </div>

        <section className="admin-panel admin-listing-panel">
          <div className="admin-panel-heading"><div><div className="eyebrow muted-eyebrow">CATALOG STATE</div><h2>Game records</h2></div><span className="admin-count">{products.data?.length ?? 0} records</span></div>
          {products.isError ? <div className="admin-inline-error">Could not load game records. <button onClick={() => void products.refetch()}>Retry</button></div> : products.isLoading ? <div className="admin-loading"><LoaderCircle className="spin" size={18} /> Loading records…</div> : products.data?.length ? (
            <div className="admin-product-list">
              {products.data.map(product => (
                <article className="admin-product-row" key={product.id}>
                  <div className="admin-product-icon"><Gamepad2 size={18} /></div>
                  <div className="admin-product-main"><div className="admin-product-title"><strong>{product.title}</strong><span className={`admin-status status-${product.status}`}>{product.status}</span></div><p>{product.categoryName || "No category"} · {formatMoney(product.priceKobo)} · Updated {new Date(product.updatedAt).toLocaleDateString("en-NG")}</p>{product.shortDescription && <small>{product.shortDescription}</small>}</div>
                  <div className="admin-product-actions">
                    {product.status === "draft" && <button className="admin-icon-action" aria-label={`Edit ${product.title}`} onClick={() => beginEditProduct(product)}><Pencil size={15} /></button>}
                    {product.status !== "archived" && <button className="admin-icon-action danger" aria-label={`Archive ${product.title}`} onClick={() => { if (window.confirm(`Archive “${product.title}”? It will be marked unavailable.`)) archiveProduct.mutate({ id: product.id }); }}><Archive size={15} /></button>}
                  </div>
                </article>
              ))}
            </div>
          ) : <div className="admin-empty"><Gamepad2 size={20} /><strong>No game records yet.</strong><span>Create a draft after confirming its facts and distribution rights from trusted sources.</span></div>}
        </section>

        {summary.data && <div className="admin-bottom-grid">
          <section className="admin-panel"><div className="admin-panel-heading"><div><div className="eyebrow muted-eyebrow">RECENT ACTIVITY</div><h2>Latest orders</h2></div><Boxes size={18} /></div>{summary.data.recentOrders.length ? <div className="admin-order-list">{summary.data.recentOrders.map(order => <div className="admin-order-row" key={order.id}><div><strong>{order.orderNumber}</strong><span>{order.customerName || order.telegramId || "Customer"} · {new Date(order.createdAt).toLocaleDateString("en-NG")}</span></div><div><strong>{formatMoney(order.totalKobo)}</strong><span>{order.paymentStatus} · {order.deliveryStatus}</span></div></div>)}</div> : <div className="admin-empty">No orders are recorded.</div>}</section>
          <section className="admin-panel"><div className="admin-panel-heading"><div><div className="eyebrow muted-eyebrow">REAL SALES ONLY</div><h2>Best sellers</h2></div><CircleDollarSign size={18} /></div>{summary.data.bestSellers.length ? <div className="admin-order-list">{summary.data.bestSellers.map(game => <div className="admin-order-row" key={game.productId}><div><strong>{game.title}</strong><span>{game.units} verified paid units</span></div><strong>{formatMoney(game.revenueKobo)}</strong></div>)}</div> : <div className="admin-empty">Sales analytics will appear after verified paid orders exist.</div>}</section>
        </div>}

        <footer className="admin-footer"><ShieldAlert size={15} /> Customer and payment actions remain unavailable until their identity, provider, and delivery checks are implemented.</footer>
      </main>
    </div>
  );
}

function Metric({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
  return <article className="admin-metric"><span className="admin-metric-icon">{icon}</span><span className="admin-metric-label">{label}</span><strong>{value}</strong><small>{detail}</small></article>;
}
