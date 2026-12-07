import { Link, useLocation, useRoute } from "wouter";
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  ChevronRight,
  CircleUserRound,
  Gamepad2,
  Grid2X2,
  Library,
  LoaderCircle,
  LockKeyhole,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { getTelegramWebApp } from "@/lib/telegram";

type Category = { id: number; name: string; slug: string; sortOrder: number };
type Product = {
  id: number;
  title: string;
  slug: string;
  shortDescription: string | null;
  description: string | null;
  priceKobo: number;
  coverImageUrl: string | null;
  categoryName: string | null;
  version: string | null;
  apkSizeBytes: number | null;
  androidMinVersion: string | null;
  available: boolean;
};
type QuoteLine = {
  productId: number;
  title: string;
  priceKobo: number;
  coverImageUrl: string | null;
  available: boolean;
};
type TelegramCustomerProfile = {
  telegramId: string;
  username: string | null;
  displayName: string;
  registeredAt: Date;
};

const CART_KEY = "playnaija-cart-v1";
const money = (kobo: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 2,
  }).format(kobo / 100);
const formatSize = (bytes: number) => {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

function readCart(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(CART_KEY) ?? "[]"
    );
    return Array.isArray(parsed)
      ? [
          ...new Set(
            parsed
              .map(id =>
                typeof id === "number"
                  ? id
                  : typeof id === "string"
                    ? Number(id)
                    : NaN
              )
              .filter(id => Number.isSafeInteger(id) && id > 0)
          ),
        ]
      : [];
  } catch {
    return [];
  }
}

function Cover({
  src,
  title,
  className = "",
}: {
  src: string | null;
  title: string;
  className?: string;
}) {
  return (
    <div className={`product-cover ${className}`}>
      {src ? (
        <img src={src} alt={`${title} cover`} loading="lazy" />
      ) : (
        <div className="cover-placeholder" aria-label="No cover image provided">
          <span className="cover-grid" />
          <Gamepad2 size={28} strokeWidth={1.25} aria-hidden="true" />
          <span className="cover-placeholder-label">COVER NOT PROVIDED</span>
        </div>
      )}
    </div>
  );
}

function QueryError({ label, retry }: { label: string; retry: () => void }) {
  return (
    <div className="state-card state-error">
      <div className="state-icon">
        <X size={20} />
      </div>
      <div>
        <h3>Couldn’t load {label}</h3>
        <p>
          Check your connection and try again. Nothing has been added or
          charged.
        </p>
      </div>
      <button className="button button-subtle" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

function ProductCard({
  product,
  onAdd,
  inCart,
}: {
  product: Product;
  onAdd: (id: number) => void;
  inCart: boolean;
}) {
  return (
    <article className="product-card">
      <Link
        href={`/product/${encodeURIComponent(product.slug)}`}
        className="product-card-link"
        aria-label={`View ${product.title}`}
      >
        <Cover
          src={product.coverImageUrl}
          title={product.title}
          className="card-cover"
        />
        <div className="product-card-body">
          <div className="product-card-meta">
            <span>{product.categoryName || "Uncategorized"}</span>
            <span
              className={
                product.available
                  ? "availability available"
                  : "availability unavailable"
              }
            >
              <i />
              {product.available ? "Available" : "Unavailable"}
            </span>
          </div>
          <h3>{product.title}</h3>
          {product.shortDescription && <p>{product.shortDescription}</p>}
        </div>
      </Link>
      <div className="product-card-bottom">
        <strong>{money(product.priceKobo)}</strong>
        <button
          className="icon-button add-button"
          aria-label={
            inCart
              ? `${product.title} is in cart`
              : `Add ${product.title} to cart`
          }
          disabled={!product.available || inCart}
          onClick={() => onAdd(product.id)}
        >
          {inCart ? <BadgeCheck size={17} /> : <Plus size={18} />}
        </button>
      </div>
    </article>
  );
}

export default function Home() {
  const [, setLocation] = useLocation();
  const [isProductRoute, productParams] = useRoute<{ slug: string }>(
    "/product/:slug"
  );
  const [isCategoryRoute, categoryParams] = useRoute<{ slug: string }>(
    "/categories/:slug"
  );
  const [isCartRoute] = useRoute("/cart");
  const [isLibraryRoute] = useRoute("/library");
  const [isProfileRoute] = useRoute("/profile");
  const [isCategoriesRoute] = useRoute("/categories");
  const [isGamesRoute] = useRoute("/games");
  const [location] = useLocation();
  const page = isProductRoute
    ? "product"
    : isCartRoute
      ? "cart"
      : isLibraryRoute
        ? "library"
        : isProfileRoute
          ? "profile"
          : isCategoryRoute
            ? "category"
            : isCategoriesRoute
              ? "categories"
              : isGamesRoute
                ? "games"
                : "home";

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [cartIds, setCartIds] = useState<number[]>(readCart);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const categorySlug = categoryParams?.slug;

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 240);
    return () => window.clearTimeout(timer);
  }, [searchInput]);
  useEffect(() => {
    try {
      window.localStorage.setItem(CART_KEY, JSON.stringify(cartIds));
    } catch {
      /* storage may be unavailable */
    }
  }, [cartIds]);
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location]);

  const categoriesQuery = trpc.catalog.listCategories.useQuery();
  const showCatalog =
    page === "home" || page === "games" || page === "category";
  const productsQuery = trpc.catalog.listProducts.useQuery(
    { search: search || undefined, categorySlug },
    { enabled: showCatalog }
  );
  const detailQuery = trpc.catalog.getProductBySlug.useQuery(
    { slug: productParams?.slug ?? "" },
    { enabled: page === "product" && Boolean(productParams?.slug) }
  );
  const quoteQuery = trpc.catalog.quoteCart.useQuery(
    { productIds: cartIds },
    { enabled: page === "cart" && cartIds.length > 0 }
  );
  const telegramWebApp = getTelegramWebApp();
  const telegramInitData = telegramWebApp?.initData ?? "";
  const telegramEnabled = telegramInitData.length > 0;
  const telegramMeQuery = trpc.telegram.me.useQuery({ initData: telegramInitData }, {
    enabled: telegramEnabled,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const categories = (categoriesQuery.data ?? []) as Category[];
  const products = (productsQuery.data ?? []) as Product[];
  const detail = detailQuery.data as Product | null | undefined;
  const quote = quoteQuery.data as
    | { lines: QuoteLine[]; totalKobo: number; currency: "NGN" }
    | undefined;
  const cartSize = cartIds.length;
  const inCart = useMemo(() => new Set(cartIds), [cartIds]);

  const addToCart = (id: number) =>
    setCartIds(current => (current.includes(id) ? current : [...current, id]));
  const removeFromCart = (id: number) =>
    setCartIds(current => current.filter(item => item !== id));
  const chooseCategory = (slug?: string) =>
    setLocation(
      slug ? `/categories/${encodeURIComponent(slug)}` : "/categories"
    );

  const nav = [
    { label: "Home", href: "/", icon: Grid2X2, active: page === "home" },
    {
      label: "Games",
      href: "/games",
      icon: Gamepad2,
      active: page === "games",
    },
    {
      label: "Categories",
      href: "/categories",
      icon: Grid2X2,
      active: page === "categories" || page === "category",
    },
    {
      label: "Library",
      href: "/library",
      icon: Library,
      active: page === "library",
    },
  ];

  const heading =
    page === "category"
      ? (categories.find(category => category.slug === categorySlug)?.name ??
        "Category listings")
      : page === "games"
        ? "All games"
        : "Explore the catalogue";

  return (
    <div className="storefront-shell">
      <div className="announcement">
        <span className="announcement-dot" /> A local home for Android gaming{" "}
        <span className="announcement-separator">·</span> Built for Naija, one
        listing at a time
      </div>
      <header className="site-header">
        <div className="header-inner">
          <Link href="/" className="brand" aria-label="PlayNaija home">
            <span className="brand-mark">
              <Gamepad2 size={21} />
            </span>
            <span>
              play<span>naija</span>
              <small>.games</small>
            </span>
          </Link>
          <nav
            className={`desktop-nav ${mobileMenuOpen ? "mobile-open" : ""}`}
            aria-label="Main navigation"
          >
            {nav.map(item => (
              <Link
                key={item.label}
                href={item.href}
                className={item.active ? "nav-link active" : "nav-link"}
              >
                <item.icon size={16} />
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="header-actions">
            <Link href="/profile" className="profile-link" aria-label="Profile">
              <CircleUserRound size={20} />
            </Link>
            <Link
              href="/cart"
              className="cart-link"
              aria-label={`Shopping cart, ${cartSize} items`}
            >
              <ShoppingCart size={19} />
              <span>Cart</span>
              {cartSize > 0 && <b>{cartSize}</b>}
            </Link>
            <button
              className="mobile-menu-button"
              onClick={() => setMobileMenuOpen(open => !open)}
              aria-label={
                mobileMenuOpen ? "Close navigation" : "Open navigation"
              }
            >
              {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
          </div>
        </div>
      </header>

      <main>
        {page === "home" && (
          <section className="hero-wrap">
            <div className="hero-panel">
              <div className="hero-orbit orbit-one" />
              <div className="hero-orbit orbit-two" />
              <div className="hero-content">
                <div className="eyebrow">
                  <span className="eyebrow-line" /> YOUR NEXT PLAY STARTS HERE
                </div>
                <h1>
                  Good games.
                  <br />
                  <em>Good energy.</em>
                </h1>
                <p>
                  A thoughtful home for Android games made for the way we play.
                  Browse the catalogue and find what’s available.
                </p>
                <div className="hero-actions">
                  <Link href="/games" className="button button-lime">
                    Explore games <ArrowRight size={17} />
                  </Link>
                  <Link href="/categories" className="hero-text-link">
                    Browse categories <ArrowDownRight size={16} />
                  </Link>
                </div>
                <div className="hero-footnote">
                  <ShieldCheck size={15} /> Listings and prices come directly
                  from the catalogue
                </div>
              </div>
              <div className="hero-art" aria-hidden="true">
                <div className="hero-ring ring-a" />
                <div className="hero-ring ring-b" />
                <div className="hero-device">
                  <div className="device-speaker" />
                  <div className="device-screen">
                    <div className="device-cross">
                      <span />
                      <i />
                    </div>
                    <div className="device-buttons">
                      <i />
                      <i />
                    </div>
                    <span className="device-dash" />
                  </div>
                </div>
                <span className="art-caption">PLAY YOUR WAY</span>
                <span className="art-index">PN / 01</span>
              </div>
            </div>
          </section>
        )}

        <section
          className={`catalog-section ${page === "home" ? "home-catalog" : "page-catalog"}`}
        >
          <div className="content-wrap">
            {(page === "home" || page === "games" || page === "category") && (
              <>
                <div className="catalog-topline">
                  <div>
                    <div className="eyebrow muted-eyebrow">
                      <span className="eyebrow-line" /> THE PLAYNAIJA SHELF
                    </div>
                    <h2>{heading}</h2>
                    <p className="section-intro">
                      Real listings from the catalogue. No placeholders, just
                      what’s actually here.
                    </p>
                  </div>
                  <span className="catalog-count">
                    {productsQuery.isSuccess
                      ? `${products.length} ${products.length === 1 ? "LISTING" : "LISTINGS"}`
                      : "CATALOGUE"}
                  </span>
                </div>
                <div className="catalog-controls">
                  <label className="search-field">
                    <Search size={18} />
                    <input
                      value={searchInput}
                      onChange={event => setSearchInput(event.target.value)}
                      placeholder="Search games…"
                      aria-label="Search games"
                    />
                    {searchInput && (
                      <button
                        onClick={() => setSearchInput("")}
                        aria-label="Clear search"
                      >
                        <X size={16} />
                      </button>
                    )}
                    <kbd>⌘ K</kbd>
                  </label>
                  <Link href="/categories" className="filter-button">
                    <Grid2X2 size={16} />
                    <span>Categories</span>
                    <ChevronRight size={15} />
                  </Link>
                </div>
                {categoriesQuery.isError ? (
                  <QueryError
                    label="categories"
                    retry={() => void categoriesQuery.refetch()}
                  />
                ) : (
                  categories.length > 0 && (
                    <div className="category-chips">
                      <button
                        className={
                          !categorySlug
                            ? "category-chip selected"
                            : "category-chip"
                        }
                        onClick={() => chooseCategory()}
                      >
                        All categories
                      </button>
                      {categories.map(category => (
                        <button
                          key={category.id}
                          className={
                            categorySlug === category.slug
                              ? "category-chip selected"
                              : "category-chip"
                          }
                          onClick={() => chooseCategory(category.slug)}
                        >
                          {category.name}
                        </button>
                      ))}
                    </div>
                  )
                )}
                {productsQuery.isError ? (
                  <QueryError
                    label="games"
                    retry={() => void productsQuery.refetch()}
                  />
                ) : productsQuery.isLoading ? (
                  <div className="loading-row">
                    <LoaderCircle className="spin" size={21} />
                    <span>Finding the catalogue…</span>
                  </div>
                ) : products.length > 0 ? (
                  <div className="product-grid">
                    {products.map(product => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        onAdd={addToCart}
                        inCart={inCart.has(product.id)}
                      />
                    ))}
                  </div>
                ) : search || categorySlug ? (
                  <div className="empty-state">
                    <div className="empty-mark">
                      <Search size={23} />
                    </div>
                    <div className="eyebrow muted-eyebrow">
                      NO MATCHES THIS TIME
                    </div>
                    <h3>No games found</h3>
                    <p>
                      Try another search or clear your category filter to see
                      all current listings.
                    </p>
                    <button
                      className="button button-subtle"
                      onClick={() => {
                        setSearchInput("");
                        chooseCategory();
                      }}
                    >
                      Clear filters <X size={15} />
                    </button>
                  </div>
                ) : (
                  <div className="empty-state catalogue-empty">
                    <div className="empty-mark">
                      <Gamepad2 size={25} />
                    </div>
                    <div className="eyebrow muted-eyebrow">
                      THE SHELF IS BEING SET
                    </div>
                    <h3>Good things take a little setup.</h3>
                    <p>
                      There are no game listings yet. Games will appear here
                      after approved APKs and their details have been added to
                      the catalogue.
                    </p>
                    <div className="empty-note">
                      <LockKeyhole size={15} /> No sample listings or
                      placeholder games are shown.
                    </div>
                  </div>
                )}
                {page === "home" &&
                  !productsQuery.isLoading &&
                  !productsQuery.isError && (
                    <div className="catalog-bottom-note">
                      <span /> Catalogue updates as approved listings are added
                    </div>
                  )}
              </>
            )}

            {page === "product" && (
              <ProductDetails
                loading={detailQuery.isLoading}
                error={detailQuery.isError}
                notFound={detailQuery.isSuccess && detail == null}
                product={detail ?? null}
                retry={() => void detailQuery.refetch()}
                inCart={detail ? inCart.has(detail.id) : false}
                onAdd={addToCart}
              />
            )}

            {page === "cart" && (
              <section className="utility-page">
                <Link href="/games" className="back-link">
                  <ArrowLeft size={16} /> Continue browsing
                </Link>
                <div className="utility-heading">
                  <div>
                    <div className="eyebrow muted-eyebrow">
                      <span className="eyebrow-line" /> YOUR BAG
                    </div>
                    <h1>Shopping cart</h1>
                    <p>
                      Prices are quoted by the catalogue server and may change
                      before checkout is available.
                    </p>
                  </div>
                  <span className="catalog-count">
                    {cartSize} {cartSize === 1 ? "ITEM" : "ITEMS"}
                  </span>
                </div>
                {cartSize === 0 ? (
                  <div className="empty-state">
                    <div className="empty-mark">
                      <ShoppingBag size={23} />
                    </div>
                    <h3>Your cart is waiting</h3>
                    <p>
                      Browse the catalogue and add available games to keep them
                      here.
                    </p>
                    <Link href="/games" className="button button-lime">
                      Explore games <ArrowRight size={16} />
                    </Link>
                  </div>
                ) : quoteQuery.isError ? (
                  <QueryError
                    label="your server-priced cart"
                    retry={() => void quoteQuery.refetch()}
                  />
                ) : quoteQuery.isLoading ? (
                  <div className="loading-row">
                    <LoaderCircle className="spin" size={21} />
                    <span>Getting current prices…</span>
                  </div>
                ) : (
                  quote && (
                    <div className="cart-layout">
                      <div className="cart-lines">
                        {quote.lines.map(line => (
                          <article key={line.productId} className="cart-line">
                            <Cover
                              src={line.coverImageUrl}
                              title={line.title}
                              className="cart-cover"
                            />
                            <div className="cart-line-copy">
                              <h3>{line.title}</h3>
                              <span
                                className={
                                  line.available
                                    ? "availability available"
                                    : "availability unavailable"
                                }
                              >
                                <i />
                                {line.available ? "Available" : "Unavailable"}
                              </span>
                              <strong>{money(line.priceKobo)}</strong>
                            </div>
                            <button
                              className="remove-button"
                              onClick={() => removeFromCart(line.productId)}
                              aria-label={`Remove ${line.title}`}
                            >
                              <Trash2 size={17} />
                              <span>Remove</span>
                            </button>
                          </article>
                        ))}
                      </div>
                      <aside className="cart-summary">
                        <div className="eyebrow muted-eyebrow">
                          ORDER SUMMARY
                        </div>
                        <div className="summary-row">
                          <span>Items</span>
                          <span>{quote.lines.length}</span>
                        </div>
                        <div className="summary-total">
                          <span>Server quote total</span>
                          <strong>{money(quote.totalKobo)}</strong>
                        </div>
                        <p className="checkout-reason">
                          <LockKeyhole size={16} /> Checkout is disabled until
                          payment and verified Telegram integration are
                          configured.
                        </p>
                        <button className="button button-disabled" disabled>
                          Checkout unavailable
                        </button>
                        <span className="summary-footnote">
                          No payment will be initiated from this page.
                        </span>
                      </aside>
                    </div>
                  )
                )}
              </section>
            )}

            {page === "categories" && (
              <div className="categories-index">
                <div className="eyebrow muted-eyebrow">
                  <span className="eyebrow-line" /> FIND YOUR KIND OF PLAY
                </div>
                <h1>Categories</h1>
                <p>Choose a category to filter current catalogue listings.</p>
                {categoriesQuery.isError ? (
                  <QueryError
                    label="categories"
                    retry={() => void categoriesQuery.refetch()}
                  />
                ) : categoriesQuery.isLoading ? (
                  <div className="loading-row">
                    <LoaderCircle className="spin" size={21} />
                    <span>Loading categories…</span>
                  </div>
                ) : categories.length ? (
                  <div className="category-directory">
                    {categories.map(category => (
                      <button
                        className="category-tile"
                        key={category.id}
                        onClick={() => chooseCategory(category.slug)}
                      >
                        <span className="category-tile-icon">
                          <Gamepad2 size={19} />
                        </span>
                        <span>{category.name}</span>
                        <ArrowRight size={16} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state compact-empty">
                    <div className="empty-mark">
                      <Grid2X2 size={22} />
                    </div>
                    <h3>No categories yet</h3>
                    <p>
                      Categories will appear here when they’re added to the
                      catalogue.
                    </p>
                  </div>
                )}
              </div>
            )}

            {page === "library" && (
              <AccountState
                icon={<Library size={23} />}
                eyebrow="YOUR COLLECTION"
                title="Your library"
                text="Your game library will be available once Telegram sign-in and account setup are connected. This storefront does not have verified account access yet."
                action="Browse games"
                href="/games"
                kind="library"
                inTelegram={telegramEnabled}
                checking={telegramEnabled && telegramMeQuery.isLoading}
                customer={(telegramMeQuery.data as TelegramCustomerProfile | undefined) ?? null}
              />
            )}
            {page === "profile" && (
              <AccountState
                icon={<CircleUserRound size={23} />}
                eyebrow="PLAYER PROFILE"
                title="Your profile starts here"
                text="Profile and purchase history need verified Telegram sign-in. Sign-in and profile setup are not configured yet, so no account or user data is shown here."
                action="Back to home"
                href="/"
                kind="profile"
                inTelegram={telegramEnabled}
                checking={telegramEnabled && telegramMeQuery.isLoading}
                customer={(telegramMeQuery.data as TelegramCustomerProfile | undefined) ?? null}
              />
            )}
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <Link href="/" className="brand footer-brand">
            <span className="brand-mark">
              <Gamepad2 size={18} />
            </span>
            <span>
              play<span>naija</span>
              <small>.games</small>
            </span>
          </Link>
          <p>
            A catalogue for Android gaming. Listings and prices are provided by
            the live catalogue.
          </p>
          <span className="footer-status">
            <i /> Catalogue mode
          </span>
        </div>
        <div className="footer-bottom">
          <span>PlayNaija · Storefront preview</span>
          <span>No payments or downloads are initiated here.</span>
        </div>
      </footer>
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {nav.map(item => (
          <Link
            key={item.label}
            href={item.href}
            className={
              item.active ? "bottom-nav-item active" : "bottom-nav-item"
            }
          >
            <item.icon size={19} />
            <span>{item.label}</span>
          </Link>
        ))}
        <Link
          href="/cart"
          className={
            page === "cart" ? "bottom-nav-item active" : "bottom-nav-item"
          }
        >
          <ShoppingCart size={19} />
          <span>Cart</span>
          {cartSize > 0 && <b>{cartSize}</b>}
        </Link>
      </nav>
    </div>
  );
}

function ProductDetails({
  loading,
  error,
  notFound,
  product,
  retry,
  inCart,
  onAdd,
}: {
  loading: boolean;
  error: boolean;
  notFound: boolean;
  product: Product | null;
  retry: () => void;
  inCart: boolean;
  onAdd: (id: number) => void;
}) {
  if (loading)
    return (
      <div className="detail-state loading-row">
        <LoaderCircle className="spin" size={22} />
        <span>Loading game details…</span>
      </div>
    );
  if (error)
    return (
      <div className="detail-state">
        <QueryError label="this game" retry={retry} />
      </div>
    );
  if (notFound)
    return (
      <div className="detail-state">
        <div className="empty-state">
          <div className="empty-mark">
            <Gamepad2 size={23} />
          </div>
          <div className="eyebrow muted-eyebrow">LISTING NOT FOUND</div>
          <h3>This game isn’t in the catalogue</h3>
          <p>
            The listing may have been removed or the address may be incorrect.
          </p>
          <Link href="/games" className="button button-lime">
            Back to games <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    );
  if (!product) return null;
  const facts = [
    product.version && { label: "Version", value: product.version },
    product.androidMinVersion && {
      label: "Android minimum",
      value: product.androidMinVersion,
    },
    typeof product.apkSizeBytes === "number" && {
      label: "APK size",
      value: formatSize(product.apkSizeBytes),
    },
  ].filter((item): item is { label: string; value: string } => Boolean(item));
  return (
    <section className="detail-page">
      <Link href="/games" className="back-link">
        <ArrowLeft size={16} /> Back to games
      </Link>
      <div className="detail-layout">
        <div className="detail-visual">
          <Cover
            src={product.coverImageUrl}
            title={product.title}
            className="detail-cover"
          />
          <div className="detail-visual-caption">
            <Smartphone size={15} /> ANDROID LISTING
          </div>
        </div>
        <div className="detail-copy">
          <div className="eyebrow muted-eyebrow">
            <span className="eyebrow-line" />{" "}
            {product.categoryName || "GAME LISTING"}
          </div>
          <div className="detail-availability">
            <span
              className={
                product.available
                  ? "availability available"
                  : "availability unavailable"
              }
            >
              <i />
              {product.available ? "Available" : "Unavailable"}
            </span>
            <span className="verified-label">
              <BadgeCheck size={14} /> Catalogue listing
            </span>
          </div>
          <h1>{product.title}</h1>
          {product.shortDescription && (
            <p className="detail-short">{product.shortDescription}</p>
          )}
          <div className="detail-price">
            {money(product.priceKobo)}
            <span>NGN · catalogue price</span>
          </div>
          <div className="detail-actions">
            <button
              className={
                product.available
                  ? "button button-lime"
                  : "button button-disabled"
              }
              disabled={!product.available || inCart}
              onClick={() => onAdd(product.id)}
            >
              {inCart ? (
                <>
                  <BadgeCheck size={17} /> Added to cart
                </>
              ) : (
                <>
                  <ShoppingCart size={17} />{" "}
                  {product.available ? "Add to cart" : "Currently unavailable"}
                </>
              )}
            </button>
            <span className="detail-price-note">
              <ShieldCheck size={15} /> No payment is taken here
            </span>
          </div>
          {product.description && (
            <div className="detail-description">
              <h2>About this listing</h2>
              <p>{product.description}</p>
            </div>
          )}
          {facts.length > 0 && (
            <div className="spec-grid">
              {facts.map(fact => (
                <div className="spec-item" key={fact.label}>
                  <span>{fact.label}</span>
                  <strong>{fact.value}</strong>
                </div>
              ))}
            </div>
          )}
          <div className="detail-caveat">
            <LockKeyhole size={15} />
            <span>
              Download and purchase flows are not enabled until verified
              Telegram sign-in and payment integration are ready.
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function AccountState({
  icon,
  eyebrow,
  title,
  text,
  action,
  href,
  kind,
  inTelegram,
  checking,
  customer,
}: {
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  text: string;
  action: string;
  href: string;
  kind: "library" | "profile";
  inTelegram: boolean;
  checking: boolean;
  customer: TelegramCustomerProfile | null;
}) {
  const verifiedCustomer = inTelegram ? customer : null;
  return (
    <section className="account-state">
      <Link href="/" className="back-link">
        <ArrowLeft size={16} /> Home
      </Link>
      <div className="empty-state account-empty">
        <div className="empty-mark">{icon}</div>
        <div className="eyebrow muted-eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {checking ? (
          <div className="account-notice">
            <LoaderCircle className="spin" size={16} /> Checking Telegram sign-in…
          </div>
        ) : verifiedCustomer ? (
          <>
            <p>
              {kind === "library"
                ? "Your Telegram identity is verified. Purchases and downloads will appear after payment and delivery are configured."
                : "Your Telegram identity is verified. Account details below were confirmed by the PlayNaija server."}
            </p>
            <div className="account-profile-facts">
              <div><span>Name</span><strong>{verifiedCustomer.displayName}</strong></div>
              <div><span>Telegram ID</span><strong>{verifiedCustomer.telegramId}</strong></div>
              {verifiedCustomer.username && <div><span>Username</span><strong>@{verifiedCustomer.username}</strong></div>}
              <div><span>Registered</span><strong>{new Date(verifiedCustomer.registeredAt).toLocaleDateString("en-NG")}</strong></div>
            </div>
            {kind === "library" && <div className="account-notice"><LockKeyhole size={15} /> No purchases are shown until paid orders and secure delivery are implemented.</div>}
          </>
        ) : (
          <>
            <p>{inTelegram ? "Telegram is open, but this launch is not verified yet. Reopen the Mini App from the official PlayNaija bot after the owner configures the Telegram connection." : "Open PlayNaija from its Telegram Mini App to verify your identity. Customer accounts remain unavailable until the store owner configures the official bot connection."}</p>
            <div className="account-notice"><LockKeyhole size={15} /> No account, order, or download data is exposed without server-verified Telegram identity.</div>
          </>
        )}
        <Link className="button button-lime" href={href}>
          {action} <ArrowRight size={16} />
        </Link>
      </div>
    </section>
  );
}
