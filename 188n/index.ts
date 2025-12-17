// app/i18n.ts
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

// JSONs
import frAccount from "@/locales/fr/account.json";
import frAdmin from "@/locales/fr/admin.json";
import frCart from "@/locales/fr/cart.json";
import frEmployees from "@/locales/fr/employees.json";
import frLogin from "@/locales/fr/login.json";
import frProducts from "@/locales/fr/products.json";
import frSettings from "@/locales/fr/settings.json";
import frStock from "@/locales/fr/stock.json";
import frTabs from "@/locales/fr/tabs.json";

import enAccount from "@/locales/en/account.json";
import enAdmin from "@/locales/en/admin.json";
import enCart from "@/locales/en/cart.json";
import enEmployees from "@/locales/en/employees.json";
import enLogin from "@/locales/en/login.json";
import enProducts from "@/locales/en/products.json";
import enSettings from "@/locales/en/settings.json";
import enStock from "@/locales/en/stock.json";
import enTabs from "@/locales/en/tabs.json";

export type AppLang = "fr" | "en";

const resources = {
  fr: {
    common: {},
    admin: frAdmin,
    settings: frSettings,
    login: frLogin,
    tabs: frTabs,
    employees: frEmployees,
    cart: frCart,
    products: frProducts,
    account: frAccount,
    stock: frStock,
  },
  en: {
    common: {},
    admin: enAdmin,
    settings: enSettings,
    login: enLogin,
    tabs: enTabs,
    employees: enEmployees,
    cart: enCart,
    products: enProducts,
    account: enAccount,
    stock: enStock,
  },
} as const;

// ✅ INIT SYNCHRONE, SAFE POUR EAS
if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: "fr",           // langue par défaut sûre
    fallbackLng: "en",
    compatibilityJSON: "v3",
    interpolation: { escapeValue: false },
    ns: ["common", "settings", "login", "admin", "tabs", "employees", "cart", "products", "account", "stock"],
    defaultNS: "common",
    react: { useSuspense: false },
    returnNull: false,
  });
}

export default i18n;
