// app/i18n.ts
import * as Localization from "expo-localization";
import * as SecureStore from "expo-secure-store";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

// JSONs de traductions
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

// Ressources + namespaces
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

export type AppLang = "fr" | "en";
const LANG_KEY = "lang";

export async function initI18n() {
  if (i18n.isInitialized) return i18n;

  const saved = (await SecureStore.getItemAsync(LANG_KEY)) as AppLang | null;
  const deviceCode =
    Localization.getLocales?.()[0]?.languageCode?.toLowerCase() === "fr" ? "fr" : "en";
  const lng: AppLang = (saved || deviceCode || "fr") as AppLang;

  await i18n.use(initReactI18next).init({
    resources,
    lng,
    fallbackLng: "en",
    compatibilityJSON: "v3",
    interpolation: { escapeValue: false },


    ns: ["common", "settings", "login", "admin", "tabs", "employees", "cart", "products", "account", "stock"],
    defaultNS: "common",

    react: { useSuspense: false },
    returnNull: false,
  });

  return i18n;
}

export async function setAppLanguage(lang: AppLang) {
  await i18n.changeLanguage(lang);
  await SecureStore.setItemAsync(LANG_KEY, lang);
}

export function getCurrentLanguage(): AppLang {
  const l = (i18n.language || "fr").slice(0, 2).toLowerCase();
  return (l === "fr" ? "fr" : "en") as AppLang;
}

export default i18n;
