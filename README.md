add# Playnaija
🎮 PlayNaija — Digital Gaming Marketplace

PlayNaija is a modern digital gaming marketplace designed to make discovering, purchasing, and accessing digital gaming products simple, secure, and convenient.

The platform provides a responsive storefront, product catalogue, customer accounts, shopping cart, secure checkout, digital product library, order management, and an administrative dashboard.

The project is designed for web browsers and future integration with Telegram Mini Apps.

---

🌐 Project Information

Property| Details
Project Name| PlayNaija
Website| https://playnaija.vercel.app
Project Type| E-commerce / Digital Marketplace
Target Market| Nigeria and international customers
Currency| Nigerian Naira (NGN)
Hosting| Vercel
Source Code| GitHub
Database| Supabase (planned / configurable)
Payment Provider| Paystack
Future Integration| Telegram Mini App

The website address and integrations are subject to successful setup and deployment.

---

✨ Core Features

1. Homepage and Storefront

- Modern, professional gaming marketplace design.
- Responsive desktop, tablet and mobile layouts.
- Featured products and categories.
- Promotional banners.
- Product search and discovery.
- Clear navigation and user-friendly interface.

2. Product Catalogue

- Organised product categories.
- Product images and descriptions.
- Individual product detail pages.
- Product pricing in Nigerian Naira.
- Product availability and stock status.
- Search, filtering and sorting.

3. Shopping Cart

- Add products to cart.
- Remove products.
- Update product quantities where applicable.
- Automatic subtotal calculation.
- Order summary.
- Persistent cart for authenticated customers.

4. Customer Accounts

- User registration.
- Secure login and logout.
- Password recovery.
- Customer profile.
- Order history.
- Account settings.

5. Checkout and Payments

- Paystack integration.
- Transaction verification through secure server-side requests.
- Order creation and payment status tracking.
- Payment success and failure handling.
- Secure checkout process.

Important: Payment confirmation must never rely solely on a successful browser redirect. Transactions must be verified with the payment provider.

6. Digital Product Library

- Access purchased digital products.
- Display purchase history.
- Secure download or delivery access.
- Prevent unauthorised access to purchased content.
- Track download availability where applicable.

7. Order Management

- Order identification.
- Customer order history.
- Payment status.
- Order status tracking.
- Purchase confirmation.
- Administrative order management.

8. Admin Dashboard

- Secure administrator authentication.
- Add and edit products.
- Delete or archive products.
- Manage categories.
- Upload product images.
- Manage product pricing.
- View customer orders.
- Manage customers.
- Review payment records.
- Monitor marketplace activity.

Administrative permissions must be enforced on the server, not merely hidden in the interface.

---

🛠️ Technology Stack

The project may use the following technologies, depending on the final implementation.

Technology| Purpose
Next.js| Frontend and application framework
React| User interface
JavaScript / TypeScript| Application logic
HTML| Page structure
CSS / Tailwind CSS| Styling and responsive layouts
Supabase| Database and authentication
Paystack| Payment processing
GitHub| Source code management
Vercel| Website hosting and deployment
Telegram Bot API| Future Telegram integration

---

📁 Project Structure

A suggested Next.js project structure:

playnaija/
│
├── public/
│   ├── images/
│   ├── banners/
│   ├── icons/
│   └── logos/
│
├── src/
│   ├── app/
│   │   ├── page.tsx
│   │   ├── layout.tsx
│   │   ├── shop/
│   │   ├── products/
│   │   ├── categories/
│   │   ├── cart/
│   │   ├── checkout/
│   │   ├── account/
│   │   ├── orders/
│   │   ├── library/
│   │   └── admin/
│   │
│   ├── components/
│   ├── hooks/
│   ├── lib/
│   ├── services/
│   ├── styles/
│   └── types/
│
├── supabase/
│   └── migrations/
│
├── .env.example
├── .gitignore
├── package.json
├── next.config.ts
├── tsconfig.json
└── README.md

The actual structure should reflect the framework and files used by the project.

---

🚀 Local Development

Requirements

- Node.js (compatible with the project's Next.js version).
- npm.
- Git.
- GitHub account.
- Supabase project, if using Supabase.

Installation

Clone the repository:

git clone YOUR_GITHUB_REPOSITORY_URL

Enter the project directory:

cd playnaija

Install dependencies:

npm install

Create your local environment file:

cp .env.example .env.local

Configure the required environment variables.

Start the development server:

npm run dev

Open:

http://localhost:3000

---

🔐 Environment Variables

Keep private credentials outside the source code.

Example ".env.example":

NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=

SUPABASE_SERVICE_ROLE_KEY=

PAYSTACK_SECRET_KEY=
NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY=

TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=

Only expose public keys through frontend environment variables. Never expose service-role keys, payment secret keys or bot tokens in browser code.

Do not commit ".env.local" or production secrets to GitHub.

---

🌍 Deployment with Vercel

PlayNaija is designed for deployment using Vercel.

Deployment Steps

1. Push the project source code to GitHub.
2. Create a Vercel account.
3. Import the PlayNaija GitHub repository.
4. Configure the build settings.
5. Add the required environment variables.
6. Deploy the application.
7. Test the production website.

Preferred website address:

https://playnaija.vercel.app

Vercel can automatically deploy new production changes when updates are pushed to the connected production branch.

Development and Production

- Development branch: Test new features and changes.
- Production branch: Contains approved changes for the live website.
- Preview deployments: Allow testing changes before publishing them.

---

🧪 Testing and Quality Assurance

Before publishing updates, verify:

- Homepage loads successfully.
- Navigation works.
- Product search works.
- Product details display correctly.
- Shopping cart calculations are accurate.
- User authentication works.
- Database operations work.
- Checkout handles payment states correctly.
- Payment verification is secure.
- Purchased products appear in the correct customer library.
- Admin access is protected.
- Mobile responsiveness is maintained.
- No critical browser or server errors remain.

Never mark a feature as completed if it has not been implemented and tested.

---

🔒 Security Requirements

- Enforce authentication and authorisation.
- Protect administrator routes.
- Validate all user inputs.
- Apply database Row Level Security where supported.
- Protect sensitive environment variables.
- Verify payments server-side.
- Prevent users from accessing other customers' orders.
- Protect digital product download URLs.
- Apply appropriate rate limiting.
- Use secure session management.
- Never store raw payment card details.

---

🔄 GitHub Update Workflow

PlayNaija uses GitHub as its source code repository.

The normal development workflow is:

Edit Source Code
       ↓
Commit Changes
       ↓
Push to GitHub
       ↓
Vercel Detects Changes
       ↓
Build and Deployment
       ↓
Updated Live Website

Every production deployment should be tested before being considered complete.

---

📱 Future Development

Planned improvements include:

- Telegram Mini App integration.
- Telegram bot notifications.
- Advanced product recommendations.
- Customer reviews and ratings.
- Discount and promotional systems.
- Referral and loyalty programmes.
- Improved analytics.
- Advanced admin reporting.
- Additional payment options.
- Performance optimisation.

These features must only be described as completed after implementation and testing.

---

📜 Project Status

Development status: In development.

PlayNaija will be released in stages. Features, integrations and services will be marked as operational only after successful implementation and verification.

---

👨‍💻 Ownership and Contribution

The PlayNaija source code repository should remain under the project owner's GitHub account.

All production changes should be version-controlled to preserve the project's development history and allow previous versions to be restored when necessary.

---

PlayNaija — Your Digital Gaming Marketplace. 🎮
