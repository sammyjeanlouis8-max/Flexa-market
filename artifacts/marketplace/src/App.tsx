import {HandoffInbox} from "@/components/Handoff";
import { Fragment } from "react";
import { useMusicConfiguration, useMusicStatus } from "@/lib/musicFeature";
import { lazy, Suspense, useEffect, useRef } from "react";
import { useExpoPushToken } from "@/hooks/useExpoPushToken";
import { usePushNavigation } from "@/hooks/usePushNavigation";
import { initNotificationSound } from "@/lib/push";
import { Switch, Route, Router as WouterRouter, useLocation, useSearch } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/auth";
import { FavoritesProvider } from "@/contexts/favorites";
import { VideoSavesProvider } from "@/contexts/videoSaves";
import { CartProvider } from "@/contexts/cart";
import { ShoppingLocationProvider } from "@/contexts/shopping-location";
import { AdminCountryProvider } from "@/contexts/admin-country";
import { BroadcastProvider } from "@/contexts/broadcast";
import { MusicUploadProvider } from "@/contexts/MusicUpload";
import { AuthRequiredProvider } from "@/components/auth/AuthRequiredModal";
import AuthIntentResume from "@/components/auth/AuthIntentResume";
import Layout from "@/components/Layout";
import { ThemeProvider } from "@/components/theme-provider";
import DeliveryCodeAlert from "@/components/DeliveryCodeAlert";
import GlobalBroadcastPlayer from "@/components/GlobalBroadcastPlayer";
const GlobalMusicPlayer = lazy(() => import("@/components/GlobalMusicPlayer"));
const MusicSponsoredBreakHost = lazy(() => import("@/components/music/MusicSponsoredBreak"));
import VideoUploadCenter from "@/components/VideoUploadCenter";
import { isNativeMobileApp } from "@/lib/nativeMobileApp";
import { prefetchCriticalRoutes } from "@/lib/prefetchRoutes";
import { isFlexaTvEnabled } from "@/lib/flexaTvLaunch";
import { PageSkeleton } from "@/components/PageSkeleton";
import { trackSiteVisit, trackPageView } from "@/lib/siteVisit";
import {
  recordMarketplaceLocation,
  takeBackNavigation,
  takeScrollRestore,
} from "@/lib/marketplaceNavHistory";

// ── All auth pages are lazy — they are visited rarely and should not bloat
// the main bundle that must download before the home page can render.
const Login            = lazy(() => import("@/pages/auth/Login"));
const LoginPhone       = lazy(() => import("@/pages/auth/LoginPhone"));
const Register         = lazy(() => import("@/pages/auth/Register"));
const ForgotPassword   = lazy(() => import("@/pages/auth/ForgotPassword"));
const SuspendedScreen  = lazy(() => import("@/pages/auth/SuspendedScreen"));
const SetNewPassword   = lazy(() => import("@/pages/auth/SetNewPassword"));

// ── Lazy-loaded pages — only downloaded when the route is visited ─────────────
const DriverSelfieMobile = lazy(() => import("@/pages/DriverSelfieMobile"));
const Home               = lazy(() => import("@/pages/Home"));
const BoostedDealPreview = lazy(() => import("@/pages/dev/BoostedDealPreview"));
const FlexaControlPreview = lazy(() => import("@/pages/dev/FlexaControlPreview"));
const CheckoutRedesignPreview = lazy(() => import("@/pages/dev/CheckoutRedesignPreview"));
const HomeGridVideoPreview = lazy(() => import("@/pages/dev/HomeGridVideoPreview"));
const Search             = lazy(() => import("@/pages/Search"));
const MarketMapPage      = lazy(() => import("@/pages/MarketMap"));
const ListingDetail      = lazy(() => import("@/pages/ListingDetail"));
const Sell               = lazy(() => import("@/pages/Sell"));
const Messages           = lazy(() => import("@/pages/Messages"));
const Offers             = lazy(() => import("@/pages/Offers"));
const Saved              = lazy(() => import("@/pages/Saved"));
const Jobs               = lazy(() => import("@/pages/Jobs"));
const Profile            = lazy(() => import("@/pages/Profile"));
const EditProfile        = lazy(() => import("@/pages/EditProfile"));
const Boost              = lazy(() => import("@/pages/Boost"));
const Sales              = lazy(() => import("@/pages/Sales"));
const Orders             = lazy(() => import("@/pages/Orders"));
const OrderDetail        = lazy(() => import("@/pages/OrderDetail"));
const OrderDelivered     = lazy(() => import("@/pages/OrderDelivered"));
const OrderLabel         = lazy(() => import("@/pages/OrderLabel"));
const Admin              = lazy(() => import("@/pages/Admin"));
const AdminLiveSupport   = lazy(() => import("@/pages/AdminLiveSupport"));
const Settings           = lazy(() => import("@/pages/Settings"));
const SettingsSecurity   = lazy(() => import("@/pages/SettingsSecurity"));
const SettingsAddresses  = lazy(() => import("@/pages/SettingsAddresses"));
const MarketDeliverySettings = lazy(() => import("@/pages/MarketDeliverySettings"));
const SettingsNotifications = lazy(() => import("@/pages/SettingsNotifications"));
const SettingsPreferences   = lazy(() => import("@/pages/SettingsPreferences"));
const SettingsCountryRegion = lazy(() => import("@/pages/SettingsCountryRegion"));
const SettingsHelp       = lazy(() => import("@/pages/SettingsHelp"));
const SettingsPayments   = lazy(() => import("@/pages/SettingsPayments"));
const SettingsIdentity   = lazy(() => import("@/pages/SettingsIdentity"));
const SettingsPrivacy    = lazy(() => import("@/pages/SettingsPrivacy"));
const SettingsVideos     = lazy(() => import("@/pages/SettingsVideos"));
const MyDrafts           = lazy(() => import("@/pages/MyDrafts"));
const DevSettingsQuickActionsPreview = lazy(() => import("@/pages/DevSettingsQuickActionsPreview"));
const SellerAnalytics    = lazy(() => import("@/pages/SellerAnalytics"));
const Support            = lazy(() => import("@/pages/Support"));
const NotFound           = lazy(() => import("@/pages/NotFound"));
const AdminFlexCardUsers    = lazy(() => import("@/pages/AdminFlexCardUsers"));
const AdminBroadcastPage          = lazy(() => import("@/pages/AdminBroadcastPage"));
const AdminSmsBroadcastPage       = lazy(() => import("@/pages/AdminSmsBroadcastPage"));
const AdminPushNotificationsPage  = lazy(() => import("@/pages/AdminPushNotificationsPage"));
const CommissionPromo       = lazy(() => import("@/pages/CommissionPromo"));
const ReferralProgramPage   = lazy(() => import("@/pages/ReferralProgram"));
const ReferralHistoryPage   = lazy(() => import("@/pages/ReferralHistory"));
const Chatbot            = lazy(() => import("@/pages/Chatbot"));
const CalculatorPage     = lazy(() => import("@/pages/Calculator"));
const WalletPage         = lazy(() => import("@/pages/Wallet"));
const WalletHistory      = lazy(() => import("@/pages/WalletHistory"));
const FlexCardRepay      = lazy(() => import("@/pages/FlexCardRepay"));
const AgentDashboard     = lazy(() => import("@/pages/AgentDashboard"));
const CheckoutSuccess    = lazy(() => import("@/pages/CheckoutSuccess"));
const StripeOnboardReturn = lazy(() => import("@/pages/StripeOnboardReturn"));
const SubscriptionPage   = lazy(() => import("@/pages/Subscription"));
const VideoPost          = lazy(() => import("@/pages/VideoPost"));
const VideoFeed          = lazy(() => import("@/pages/VideoFeed"));
const VideoDiscover      = lazy(() => import("@/pages/VideoDiscover"));
const VideoFavorites     = lazy(() => import("@/pages/VideoFavorites"));
const MyBoosts           = lazy(() => import("@/pages/MyBoosts"));
const BoosterMyBoosts    = lazy(() => import("@/pages/booster/BoosterMyBoosts"));
const BoosterCreate      = lazy(() => import("@/pages/booster/BoosterCreate"));
const BoostAnalytics     = lazy(() => import("@/pages/BoostAnalytics"));
const BoostAnalyticsDetail = lazy(() => import("@/pages/BoostAnalyticsDetail"));
const BoosterAudiences   = lazy(() => import("@/pages/booster/BoosterAudiences"));
const BoosterHelp        = lazy(() => import("@/pages/booster/BoosterHelp"));
const PrivacyPolicy      = lazy(() => import("@/pages/PrivacyPolicy"));
const TermsOfService     = lazy(() => import("@/pages/TermsOfService"));
const About              = lazy(() => import("@/pages/About"));
const Contact            = lazy(() => import("@/pages/Contact"));
const DeleteAccount      = lazy(() => import("@/pages/DeleteAccount"));
const CommunityGuidelines = lazy(() => import("@/pages/CommunityGuidelines"));
const RefundPolicy       = lazy(() => import("@/pages/RefundPolicy"));
const SellerPolicy       = lazy(() => import("@/pages/SellerPolicy"));
const ShippingPolicy     = lazy(() => import("@/pages/ShippingPolicy"));
const Cookies            = lazy(() => import("@/pages/Cookies"));
const Safety             = lazy(() => import("@/pages/Safety"));
const TrustCenter        = lazy(() => import("@/pages/TrustCenter"));
const ProhibitedItems    = lazy(() => import("@/pages/ProhibitedItems"));
const ContentPolicy      = lazy(() => import("@/pages/ContentPolicy"));
const ReportAbuse        = lazy(() => import("@/pages/ReportAbuse"));
const IntellectualProperty = lazy(() => import("@/pages/IntellectualProperty"));
const DataDeletion       = lazy(() => import("@/pages/DataDeletion"));
const Eula               = lazy(() => import("@/pages/Eula"));
const Dmca               = lazy(() => import("@/pages/Dmca"));
const Accessibility      = lazy(() => import("@/pages/Accessibility"));
const HelpCenter         = lazy(() => import("@/pages/HelpCenter"));
const FAQ                = lazy(() => import("@/pages/FAQ"));
const KYCVerification    = lazy(() => import("@/pages/KYCVerification"));
const ApplyForDriver        = lazy(() => import("@/pages/ApplyForDriver"));
const AvailableDeliveries   = lazy(() => import("@/pages/AvailableDeliveries"));
const DeliveryTracking      = lazy(() => import("@/pages/DeliveryTracking"));
const PublicTracking        = lazy(() => import("@/pages/PublicTracking"));
const DriverSuspensionPage  = lazy(() => import("@/pages/DriverSuspensionPage"));
const WalletTransfer        = lazy(() => import("@/pages/WalletTransfer"));
const AgentApplication               = lazy(() => import("@/pages/AgentApplication"));
const AgentDirectory                 = lazy(() => import("@/pages/AgentDirectory"));
const AdminDriverApplicationsPage    = lazy(() => import("@/pages/AdminDriverApplicationsPage"));
const AdminAgentApplicationsPage     = lazy(() => import("@/pages/AdminAgentApplicationsPage"));
const AdminVehiclePanel              = lazy(() => import("@/pages/AdminVehiclePanel"));
const AdminDriversLiveMap            = lazy(() => import("@/pages/AdminDriversLiveMap"));
const DriverDashboard                = lazy(() => import("@/pages/DriverDashboard"));
const DriverJobDetail                = lazy(() => import("@/pages/DriverJobDetail"));
const ManagerDashboard               = lazy(() => import("@/pages/ManagerDashboard"));
const DriverApplicationStatus        = lazy(() => import("@/pages/DriverApplicationStatus"));
const Cart                           = lazy(() => import("@/pages/Cart"));
const LoanPage                       = lazy(() => import("@/pages/LoanPage"));
const AdminLoanPanel                 = lazy(() => import("@/pages/AdminLoanPanel"));
const AdminFraudPanel                = lazy(() => import("@/pages/AdminFraudPanel"));
const AdminDeliveriesPage            = lazy(() => import("@/pages/AdminDeliveriesPage"));
const CreditScorePage                = lazy(() => import("@/pages/CreditScorePage"));
const BNPLPage                       = lazy(() => import("@/pages/BNPLPage"));
const Leaderboard                    = lazy(() => import("@/pages/Leaderboard"));
const FlexaTV                        = lazy(() => import("@/pages/FlexaTV"));
const FlexaTvDisabled                = lazy(() => import("@/pages/FlexaTvDisabled"));
const FlexaMusic                     = lazy(() => import("@/pages/FlexaMusic"));
const MusicPublicPlayer              = lazy(() => import("@/pages/MusicPublicPlayer"));
const AdminMusic                     = lazy(() => import("@/pages/AdminMusic"));
const AdminTransactions              = lazy(() => import("@/pages/AdminTransactions"));
const AdminStripeTransactions        = lazy(() => import("@/pages/AdminStripeTransactions"));
const AdminHaitiTransactions         = lazy(() => import("@/pages/AdminHaitiTransactions"));
const AdminVipSubscriptions          = lazy(() => import("@/pages/AdminVipSubscriptions"));
const FlexaMusicEarnings             = lazy(() => import("@/pages/FlexaMusicEarnings"));
const FlexaMusicUpload               = lazy(() => import("@/pages/FlexaMusicUpload"));
const FlexaMusicLicensingAgreement   = lazy(() => import("@/pages/FlexaMusicLicensingAgreement"));
const AdminTV                        = lazy(() => import("@/pages/AdminTV"));
const AdminTVProgramForm             = lazy(() => import("@/pages/AdminTVProgramForm"));
const AdminActivityPage              = lazy(() => import("@/pages/AdminActivityPage"));
const AdminActionsPage               = lazy(() => import("@/pages/AdminActionsPage"));
const MusicSponsoredAdsPreview = lazy(() => import("@/pages/dev/MusicSponsoredAdsPreview"));
const AdminUsers         = lazy(() => import("@/pages/AdminUsers"));
const AdminMore          = lazy(() => import("@/pages/AdminMore"));
const NotificationDetail = lazy(() => import("@/pages/NotificationDetail"));
const VideoProfile       = lazy(() => import("@/pages/VideoProfile"));
const BoosterMediaReviews = lazy(() => import("@/pages/booster/BoosterMediaReviews"));
const FlexaWholesale                 = lazy(() => import("@/pages/FlexaWholesale"));
const WholesaleProduct               = lazy(() => import("@/pages/WholesaleProduct"));
const WholesaleSeller                = lazy(() => import("@/pages/WholesaleSeller"));
const WholesaleCategories            = lazy(() => import("@/pages/wholesale/WholesaleCategories"));
const WholesaleCategory              = lazy(() => import("@/pages/wholesale/WholesaleCategory"));
const WholesaleStore                 = lazy(() => import("@/pages/wholesale/WholesaleStore"));
const WholesaleWarehouses            = lazy(() => import("@/pages/wholesale/WholesaleWarehouses"));
const WholesaleCountry               = lazy(() => import("@/pages/wholesale/WholesaleCountry"));
const WholesaleFavorites             = lazy(() => import("@/pages/wholesale/WholesaleFavorites"));
const WholesaleInquiries             = lazy(() => import("@/pages/wholesale/WholesaleInquiries"));
const WholesaleNotifications         = lazy(() => import("@/pages/wholesale/WholesaleNotifications"));
const WholesaleSearch                = lazy(() => import("@/pages/wholesale/WholesaleSearch"));
const WholesaleHelp                  = lazy(() => import("@/pages/wholesale/WholesaleHelp"));
const WholesaleSellerDashboard       = lazy(() => import("@/pages/wholesale/WholesaleSellerDashboard"));
const WholesaleSellerWarehouse       = lazy(() => import("@/pages/wholesale/WholesaleSellerWarehouse"));
const WholesaleSellerCustomers       = lazy(() => import("@/pages/wholesale/WholesaleSellerCustomers"));
const WholesaleSellerInquiries       = lazy(() => import("@/pages/wholesale/WholesaleSellerInquiries"));
const WholesaleSellerEarnings        = lazy(() => import("@/pages/wholesale/WholesaleSellerEarnings"));
const WholesaleSellerSettings        = lazy(() => import("@/pages/wholesale/WholesaleSellerSettings"));
const WholesaleSellerPlans           = lazy(() => import("@/pages/wholesale/WholesaleSellerPlans"));
const WholesaleSellerEdit            = lazy(() => import("@/pages/wholesale/WholesaleSellerEdit"));
const WholesaleOnboarding            = lazy(() => import("@/pages/wholesale/WholesaleOnboarding"));
const WholesaleAdmin                 = lazy(() => import("@/pages/wholesale/WholesaleAdmin"));
const WholesaleAdminProducts         = lazy(() => import("@/pages/wholesale/WholesaleAdminProducts"));
const WholesaleAdminSellers          = lazy(() => import("@/pages/wholesale/WholesaleAdminSellers"));
const WholesaleAdminWarehouses       = lazy(() => import("@/pages/wholesale/WholesaleAdminWarehouses"));
const WholesaleDeals                 = lazy(() => import("@/pages/wholesale/WholesaleDeals"));
const WholesaleQuoteDetail           = lazy(() => import("@/pages/wholesale/WholesaleQuoteDetail"));
const WholesaleSellerQuotations      = lazy(() => import("@/pages/wholesale/WholesaleSellerQuotations"));
const WholesaleChatDevis             = lazy(() => import("@/pages/wholesale/WholesaleChatDevis"));
const WholesalePaymentCheckout       = lazy(() => import("@/pages/wholesale/WholesalePaymentCheckout"));
const WholesaleTerms                 = lazy(() => import("@/pages/wholesale/WholesaleTerms"));
const WholesaleOrderDetail           = lazy(() => import("@/pages/wholesale/WholesaleOrders"));
const WholesaleOrdersHub             = lazy(() => import("@/pages/wholesale/WholesaleOrders").then(m => ({ default: m.WholesaleOrdersHub })));
const WholesaleAdminCommerce         = lazy(() => import("@/pages/wholesale/WholesaleAdminCommerce"));
const WholesaleRecent                = lazy(() => import("@/pages/wholesale/WholesaleRecent"));
const WholesaleCompare               = lazy(() => import("@/pages/wholesale/WholesaleCompare"));
const WholesaleMap                   = lazy(() => import("@/pages/wholesale/WholesaleMap"));
const WholesaleCity                  = lazy(() => import("@/pages/wholesale/WholesaleCity"));
const WholesaleFeatured              = lazy(() => import("@/pages/wholesale/WholesaleFeatured"));
const WholesaleInquiryDetail         = lazy(() => import("@/pages/wholesale/WholesaleInquiryDetail"));
const WholesalePickup                = lazy(() => import("@/pages/wholesale/WholesalePickup"));
const WholesaleVerification          = lazy(() => import("@/pages/wholesale/WholesaleVerification"));
const WholesaleSellerInventory       = lazy(() => import("@/pages/wholesale/WholesaleSellerInventory"));
const WholesaleSellerDrafts          = lazy(() => import("@/pages/wholesale/WholesaleSellerDrafts"));
const WholesaleSellerArchived        = lazy(() => import("@/pages/wholesale/WholesaleSellerArchived"));
const WholesaleSellerMedia           = lazy(() => import("@/pages/wholesale/WholesaleSellerMedia"));
const WholesaleSellerTiers           = lazy(() => import("@/pages/wholesale/WholesaleSellerTiers"));
const WholesaleSellerHours           = lazy(() => import("@/pages/wholesale/WholesaleSellerHours"));
const WholesaleSellerTeam            = lazy(() => import("@/pages/wholesale/WholesaleSellerTeam"));
const WholesaleSellerAnalytics       = lazy(() => import("@/pages/wholesale/WholesaleSellerAnalytics"));
const WholesaleSellerBoost           = lazy(() => import("@/pages/wholesale/WholesaleSellerBoost"));
const WholesaleSellerReviews         = lazy(() => import("@/pages/wholesale/WholesaleSellerReviews"));
const WholesaleSellerDocuments       = lazy(() => import("@/pages/wholesale/WholesaleSellerDocuments"));
const WholesaleSellerAvailability    = lazy(() => import("@/pages/wholesale/WholesaleSellerAvailability"));
const WholesaleSellerProfile         = lazy(() => import("@/pages/wholesale/WholesaleSellerProfile"));
const WholesaleDisputes              = lazy(() => import("@/pages/wholesale/WholesaleDisputes"));
const WholesaleBlocked               = lazy(() => import("@/pages/wholesale/WholesaleBlocked"));
const FlexaRestaurant                = lazy(() => import("@/pages/FlexaRestaurant"));
const RestaurantDiscover             = lazy(() => import("@/pages/restaurant/Discover"));
const RestaurantMapPage              = lazy(() => import("@/pages/restaurant/RestaurantMap"));
const RestaurantDetail               = lazy(() => import("@/pages/restaurant/RestaurantDetail"));
const RestaurantDishDetail           = lazy(() => import("@/pages/restaurant/DishDetail"));
const RestaurantAdd                  = lazy(() => import("@/pages/restaurant/AddRestaurant"));
const RestaurantOwnerDashboard       = lazy(() => import("@/pages/restaurant/OwnerDashboard"));
const RestaurantOwnerSettings        = lazy(() => import("@/pages/restaurant/OwnerSettings"));
const RestaurantDishModels           = lazy(() => import("@/pages/restaurant/DishModels"));
const RestaurantDailyMenu            = lazy(() => import("@/pages/restaurant/DailyMenu"));
const RestaurantOrders               = lazy(() => import("@/pages/restaurant/Orders"));
const RestaurantReservations         = lazy(() => import("@/pages/restaurant/Reservations"));
const RestaurantIdentityVerification = lazy(() => import("@/pages/restaurant/IdentityVerification"));
const RestaurantFoodSafetyQuiz       = lazy(() => import("@/pages/restaurant/FoodSafetyQuiz"));
const RestaurantMyOrders             = lazy(() => import("@/pages/restaurant/MyOrders"));
const RestaurantMyReservations       = lazy(() => import("@/pages/restaurant/MyReservations"));
const RestaurantCart                 = lazy(() => import("@/pages/restaurant/Cart"));
const RestaurantCheckout             = lazy(() => import("@/pages/restaurant/Checkout"));
const RestaurantFavorites            = lazy(() => import("@/pages/restaurant/Favorites"));
const WholesaleAdminCategories       = lazy(() => import("@/pages/wholesale/WholesaleAdminCategories"));
const WholesaleAdminCountries        = lazy(() => import("@/pages/wholesale/WholesaleAdminCountries"));
const WholesaleAdminChats            = lazy(() => import("@/pages/wholesale/WholesaleAdminChats"));
const WholesaleAdminReports          = lazy(() => import("@/pages/wholesale/WholesaleAdminReports"));
const WholesaleAdminFlags            = lazy(() => import("@/pages/wholesale/WholesaleAdminFlags"));
const MusicSponsoredAds              = lazy(() => import("@/pages/MusicSponsoredAds"));
const AdminRestaurants               = lazy(() => import("@/pages/AdminRestaurants"));
const AdminRestaurantCountries       = lazy(() => import("@/pages/AdminRestaurantCountries"));
const SedureBeauty                   = lazy(() => import("@/pages/SedureBeauty"));
const BeautyCategoriesPage           = lazy(() => import("@/pages/beauty/Categories"));
const BeautyMapPage                  = lazy(() => import("@/pages/beauty/Map"));
const BeautyBusinessDetail           = lazy(() => import("@/pages/beauty/BusinessDetail"));
const BeautyProfessionalDetail       = lazy(() => import("@/pages/beauty/ProfessionalDetail"));
const BeautyServiceDetail            = lazy(() => import("@/pages/beauty/ServiceDetail"));
const BeautyBook                     = lazy(() => import("@/pages/beauty/Book"));
const BeautyBookingConfirmation      = lazy(() => import("@/pages/beauty/BookingConfirmation"));
const BeautyMyAppointments           = lazy(() => import("@/pages/beauty/MyAppointments"));
const BeautyFavorites                = lazy(() => import("@/pages/beauty/Favorites"));
const BeautyOnboarding               = lazy(() => import("@/pages/beauty/Onboarding"));
const BeautyCenterDashboard          = lazy(() => import("@/pages/beauty/center/Dashboard"));
const BeautyCenterServices           = lazy(() => import("@/pages/beauty/center/Services"));
const BeautyCenterStaff              = lazy(() => import("@/pages/beauty/center/Staff"));
const BeautyCenterCalendar           = lazy(() => import("@/pages/beauty/center/Calendar"));
const BeautyCenterPortfolio          = lazy(() => import("@/pages/beauty/center/Portfolio"));
const BeautyCenterRevenue            = lazy(() => import("@/pages/beauty/center/Revenue"));
const BeautyCenterReviews            = lazy(() => import("@/pages/beauty/center/Reviews"));
const BeautyCenterSettings           = lazy(() => import("@/pages/beauty/center/Settings"));
const AdminBeauty                    = lazy(() => import("@/pages/AdminBeauty"));
const FlexaServices                  = lazy(() => import("@/pages/FlexaServices"));
const ServicesCategoriesPage         = lazy(() => import("@/pages/services/Categories"));
const ServicesMapPage                = lazy(() => import("@/pages/services/Map"));
const ServicesBusinessDetail         = lazy(() => import("@/pages/services/BusinessDetail"));
const ServicesProfessionalDetail     = lazy(() => import("@/pages/services/ProfessionalDetail"));
const ServicesServiceDetail          = lazy(() => import("@/pages/services/ServiceDetail"));
const ServicesBook                   = lazy(() => import("@/pages/services/Book"));
const ServicesBookingConfirmation    = lazy(() => import("@/pages/services/BookingConfirmation"));
const ServicesMyBookings             = lazy(() => import("@/pages/services/MyBookings"));
const ServicesFavorites              = lazy(() => import("@/pages/services/Favorites"));
const ServicesOnboarding             = lazy(() => import("@/pages/services/Onboarding"));
const ServicesVerification           = lazy(() => import("@/pages/services/Verification"));
const ServicesSafetyCenter           = lazy(() => import("@/pages/services/SafetyCenter"));
const ServicesBookingPins            = lazy(() => import("@/pages/services/BookingPins"));
const ServicesCenterDashboard        = lazy(() => import("@/pages/services/center/Dashboard"));
const ServicesCenterServices         = lazy(() => import("@/pages/services/center/Services"));
const ServicesCenterStaff            = lazy(() => import("@/pages/services/center/Staff"));
const ServicesCenterCalendar         = lazy(() => import("@/pages/services/center/Calendar"));
const ServicesCenterPortfolio        = lazy(() => import("@/pages/services/center/Portfolio"));
const ServicesCenterRevenue          = lazy(() => import("@/pages/services/center/Revenue"));
const ServicesCenterReviews          = lazy(() => import("@/pages/services/center/Reviews"));
const ServicesCenterQuotes           = lazy(() => import("@/pages/services/center/Quotes"));
const ServicesCenterSettings         = lazy(() => import("@/pages/services/center/Settings"));
const ServicesMyQuotes               = lazy(() => import("@/pages/services/MyQuotes"));
const ServicesQuote                  = lazy(() => import("@/pages/services/Quote"));
const AdminServices                  = lazy(() => import("@/pages/AdminServices"));
const AdminServicesLive              = lazy(() => import("@/pages/AdminServicesLive"));
const AdminAiControl                 = lazy(() => import("@/pages/AdminAiControl"));
const AdminHomeBanners               = lazy(() => import("@/pages/AdminHomeBanners"));
const AdminSystemHealth              = lazy(() => import("@/pages/AdminSystemHealth"));
const AdminEmergency                 = lazy(() => import("@/pages/AdminEmergency"));
const AdminGlobalSearch              = lazy(() => import("@/pages/AdminGlobalSearch"));
const AdminAccessCenter = lazy(() => import("@/pages/AdminAccessCenter"));
const AdminMfaSetup                  = lazy(() => import("@/pages/AdminMfaSetup"));
const AdminFinanceReconciliation     = lazy(() => import("@/pages/AdminFinanceReconciliation"));
const AdminDeliveryLive              = lazy(() => import("@/pages/AdminDeliveryLive"));
const AdminBulkModeration            = lazy(() => import("@/pages/AdminBulkModeration"));
const AdminAuditExport               = lazy(() => import("@/pages/AdminAuditExport"));
const DigitalServicesHome            = lazy(() => import("@/pages/services/digital/DigitalServicesHome"));
const DigitalServiceDetail           = lazy(() => import("@/pages/services/digital/DigitalServiceDetail"));
const DigitalServiceSell             = lazy(() => import("@/pages/services/digital/DigitalServiceSell"));
const DigitalDevis                   = lazy(() => import("@/pages/services/digital/DigitalDevis"));
const DigitalDevisPay                = lazy(() => import("@/pages/services/digital/DigitalDevisPay"));
const DigitalOrders                  = lazy(() => import("@/pages/services/digital/DigitalOrders"));
const DigitalProviderProfile         = lazy(() => import("@/pages/services/digital/DigitalProviderProfile"));
const FlexaAutoparts                 = lazy(() => import("@/pages/FlexaAutoparts"));
const AutopartsCategoriesPage        = lazy(() => import("@/pages/autoparts/Categories"));
const AutopartsStoresPage            = lazy(() => import("@/pages/autoparts/Stores"));
const AutopartsStoreDetailPage       = lazy(() => import("@/pages/autoparts/StoreDetail"));
const AutopartsRegisterPage          = lazy(() => import("@/pages/autoparts/Register"));
const AutopartsRegisterStatusPage    = lazy(() => import("@/pages/autoparts/RegisterStatus"));
const AutopartsVerificationPage      = lazy(() => import("@/pages/autoparts/Verification"));
const AdminInternationalBusinessDocuments = lazy(() => import("@/pages/AdminInternationalBusinessDocuments"));
const AutopartsEditStorePage         = lazy(() => import("@/pages/autoparts/EditStore"));
const AutopartsMerchantDashboardPage = lazy(() => import("@/pages/autoparts/MerchantDashboard"));
const AutopartsAddProductPage        = lazy(() => import("@/pages/autoparts/AddProduct"));
const AutopartsEditProductPage       = lazy(() => import("@/pages/autoparts/EditProduct"));
const AutopartsInventoryPage         = lazy(() => import("@/pages/autoparts/Inventory"));
const AutopartsProductDetailPage     = lazy(() => import("@/pages/autoparts/ProductDetail"));
const AutopartsRequestPartPage       = lazy(() => import("@/pages/autoparts/RequestPart"));
const AutopartsRequestsPage          = lazy(() => import("@/pages/autoparts/Requests"));
const AutopartsGaragePage            = lazy(() => import("@/pages/autoparts/Garage"));
const AutopartsCompatibilityPage     = lazy(() => import("@/pages/autoparts/Compatibility"));
const AutopartsScanResultsPage       = lazy(() => import("@/pages/autoparts/ScanResults"));
const AutopartsMyOrdersPage          = lazy(() => import("@/pages/autoparts/MyOrders"));
const AutopartsCartPage              = lazy(() => import("@/pages/autoparts/Cart"));
const AutopartsSellerRequestsPage    = lazy(() => import("@/pages/autoparts/SellerRequests"));
const AutopartsOrderDetailPage       = lazy(() => import("@/pages/autoparts/OrderDetail"));
const AutopartsFavoritesPage         = lazy(() => import("@/pages/autoparts/Favorites"));
const AutopartsMapPage               = lazy(() => import("@/pages/autoparts/Map"));
const AutopartsMerchantRevenuePage   = lazy(() => import("@/pages/autoparts/MerchantRevenue"));
const AutopartsMerchantReviewsPage   = lazy(() => import("@/pages/autoparts/MerchantReviews"));
const SmartScanPage                  = lazy(() => import("@/pages/smart-scan/SmartScan"));
const AdminAutoparts                 = lazy(() => import("@/pages/AdminAutoparts"));
const BakeryCategoryPage = lazy(() => import("@/pages/restaurant/CategoryDiscover").then((m) => ({ default: m.BakeryCategoryPage })));
const BarbershopCategoryPage = lazy(() => import("@/pages/beauty/CategoryDiscover").then((m) => ({ default: m.BarbershopCategoryPage })));
const BeautyCategoryBySlugPage = lazy(() => import("@/pages/beauty/CategoryDiscover").then((m) => ({ default: m.BeautyCategoryBySlugPage })));
const BeautyDiscover = lazy(() => import("@/pages/beauty/Discover").then((m) => ({ default: m.BeautyDiscoverPage })));
const BeautyStudioCategoryPage = lazy(() => import("@/pages/beauty/CategoryDiscover").then((m) => ({ default: m.BeautyStudioCategoryPage })));
const CateringCategoryPage = lazy(() => import("@/pages/restaurant/CategoryDiscover").then((m) => ({ default: m.CateringCategoryPage })));
const FoodTruckCategoryPage = lazy(() => import("@/pages/restaurant/CategoryDiscover").then((m) => ({ default: m.FoodTruckCategoryPage })));
const HomeKitchenCategoryPage = lazy(() => import("@/pages/restaurant/CategoryDiscover").then((m) => ({ default: m.HomeKitchenCategoryPage })));
const RestaurantCategoryPage = lazy(() => import("@/pages/restaurant/CategoryDiscover").then((m) => ({ default: m.RestaurantCategoryPage })));
const ServicesBarbershopRedirectPage = lazy(() => import("@/pages/services/CategoryDiscover").then((m) => ({ default: m.ServicesBarbershopRedirectPage })));
const ServicesCategoryBySlugPage = lazy(() => import("@/pages/services/CategoryDiscover").then((m) => ({ default: m.ServicesCategoryBySlugPage })));
const ServicesDiscover = lazy(() => import("@/pages/services/Discover").then((m) => ({ default: m.ServicesDiscoverPage })));
const ServicesStudioRedirectPage = lazy(() => import("@/pages/services/CategoryDiscover").then((m) => ({ default: m.ServicesStudioRedirectPage })));


// ── Query client ──────────────────────────────────────────────────────────────
// Retry up to 3 times for server errors (502/503/504) which happen during
// Render deployments while the new instance is warming up.  Don't retry
// on 4xx client errors (bad request, auth, etc.) — those won't self-heal.
function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 3) return false;
  const status = (error as any)?.status ?? (error as any)?.response?.status;
  if (status && status < 500) return false; // 4xx → no retry
  return true; // network error or 5xx → retry
}

// Exponential back-off: 1 s, 4 s, 9 s (capped at 10 s)
function retryDelay(attempt: number): number {
  return Math.min(1_000 * attempt ** 2, 10_000);
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 3 * 60_000,    // 3 min — data stays "fresh"; repeat visits feel instant
      gcTime: 20 * 60_000,      // 20 min — keep unused data in memory across navigation
      retry: shouldRetry,
      retryDelay,
      refetchOnWindowFocus: false,
      networkMode: "always",    // never pause queries on offline-detection false-positives
    },
    mutations: {
      retry: (failureCount, error) => shouldRetry(failureCount, error),
      retryDelay,
    },
  },
});

// Apply saved theme immediately before React renders to avoid flash.
(function applyStoredTheme() {
  try {
    const saved = localStorage.getItem("flexamarket_theme");
    document.documentElement.classList.toggle("dark", saved === "dark");
  } catch { /* non-critical */ }
})();

// ── Redirect any unknown route to home ────────────────────────────────────────
function RedirectHome() {
  const [, nav] = useLocation();
  useEffect(() => { nav("/", { replace: true }); }, [nav]);
  return null;
}

function MyListingsRedirect() {
  const { user, isLoading } = useAuth();
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (isLoading) return;
    setLocation(user?.id ? `/profile/${user.id}` : "/auth/login");
  }, [isLoading, user, setLocation]);
  return null;
}

// ── Routed layout (authenticated + public pages) ───────────────────────────────
function LayoutRoutes() {
  const [location, setLocation] = useLocation();
  useEffect(() => {
    trackSiteVisit();
  }, []);
  useEffect(() => {
    trackPageView(location);
  }, [location]);
  useEffect(() => {
    prefetchCriticalRoutes();
  }, []);
  const routes = (
    <Suspense fallback={<PageSkeleton />}>
        <Switch>
          {/* These also render inside Android's in-document menu when a guest
              page redirects to sign-in. The root router still owns browser URLs. */}
          <Route path="/auth/login" component={Login} />
          <Route path="/auth/login-phone" component={LoginPhone} />
          <Route path="/login">
            {() => { setLocation("/auth/login"); return null; }}
          </Route>
          <Route path="/auth/register" component={Register} />
          <Route path="/auth/forgot-password" component={ForgotPassword} />
          <Route path="/auth/suspended" component={SuspendedScreen} />
          <Route path="/auth/set-new-password" component={SetNewPassword} />
          <Route path="/" component={Home} />
          <Route path="/dev/boosted-deal-preview" component={BoostedDealPreview} />
          <Route path="/dev/settings-quick-actions-preview" component={DevSettingsQuickActionsPreview} />
          <Route path="/dev/flexa-control-preview" component={FlexaControlPreview} />
          <Route path="/dev/checkout-redesign-preview" component={CheckoutRedesignPreview} />
          <Route path="/dev/home-grid-video-preview" component={HomeGridVideoPreview} />
          <Route path="/search" component={Search} />
          <Route path="/map" component={MarketMapPage} />
          <Route path="/listings/create">
            {() => { setLocation("/sell"); return null; }}
          </Route>
          <Route path="/videos/watch" component={VideoFeed} />
          <Route path="/videos/favorites" component={VideoFavorites} />
          <Route path="/videos" component={VideoDiscover} />
          <Route path="/booster/create" component={BoosterCreate} />
          <Route path="/booster/analytics">
            {() => { setLocation("/boost-analytics"); return null; }}
          </Route>
          <Route path="/boost-analytics/:boostId" component={BoostAnalyticsDetail} />
          <Route path="/boost-analytics" component={BoostAnalytics} />
          <Route path="/booster/audiences" component={BoosterAudiences} />
          <Route path="/booster/help" component={BoosterHelp} />
          <Route path="/booster" component={BoosterMyBoosts} />
          <Route path="/my-boosts">
            {() => { setLocation("/booster"); return null; }}
          </Route>
          <Route path="/my-boosts-classic" component={MyBoosts} />
          <Route path="/listings/:id/video" component={VideoPost} />
          <Route path="/listings/:id" component={ListingDetail} />
          <Route path="/sell" component={Sell} />
          <Route path="/messages"><Messages /></Route>
          <Route path="/messages/:id"><Messages /></Route>
          <Route path="/offers" component={Offers} />
          <Route path="/saved" component={Saved} />
          <Route path="/favorites">
            {() => { setLocation("/saved"); return null; }}
          </Route>
          <Route path="/jobs" component={Jobs} />
          <Route path="/my-listings" component={MyListingsRedirect} />
          <Route path="/analytics">
            {() => { setLocation("/settings/analytics"); return null; }}
          </Route>
          <Route path="/addresses">
            {() => { setLocation("/settings/addresses"); return null; }}
          </Route>
          <Route path="/notifications">
            {() => { setLocation("/settings/notifications"); return null; }}
          </Route>
          <Route path="/privacy">
            {() => { setLocation("/privacy-policy"); return null; }}
          </Route>
          <Route path="/legal/privacy">
            {() => { setLocation("/privacy-policy"); return null; }}
          </Route>
          <Route path="/legal/terms">
            {() => { setLocation("/terms"); return null; }}
          </Route>
          <Route path="/legal/community-guidelines">
            {() => { setLocation("/community-guidelines"); return null; }}
          </Route>
          <Route path="/driver-apply">
            {() => { setLocation("/delivery/apply"); return null; }}
          </Route>
          <Route path="/website">
            {() => { setLocation("/"); return null; }}
          </Route>
          <Route path="/profile/edit" component={EditProfile} />
          <Route path="/profile/:id" component={Profile} />
          <Route path="/boost/:listingId" component={Boost} />
          <Route path="/sales" component={Sales} />
          <Route path="/orders" component={Orders} />
          <Route path="/orders/:id/label" component={OrderLabel} />
          <Route path="/orders/:id/delivered" component={OrderDelivered} />
          <Route path="/orders/:id" component={OrderDetail} />
          <Route path="/manager" component={ManagerDashboard} />
          <Route path="/driver/dashboard" component={DriverDashboard} />
          <Route path="/driver/status" component={DriverApplicationStatus} />
          <Route path="/admin/deliveries" component={AdminDeliveriesPage} />
              <Route path="/admin/driver-applications" component={AdminDriverApplicationsPage} />
          <Route path="/admin/agent-applications" component={AdminAgentApplicationsPage} />
          {/* Flexa Control dedicated section routes (same Admin shell, path-driven panels) */}
          <Route path="/admin/operations" component={Admin} />
          <Route path="/admin/appeals" component={Admin} />
          <Route path="/admin/users" component={Admin} />
          <Route path="/admin/team" component={Admin} />
          <Route path="/admin/support" component={Admin} />
          <Route path="/admin/live-support" component={AdminLiveSupport} />
          <Route path="/admin/security" component={Admin} />
          <Route path="/admin/listings" component={Admin} />
          <Route path="/admin/reports" component={Admin} />
          <Route path="/admin/flagged" component={Admin} />
          <Route path="/admin/moderation" component={Admin} />
          <Route path="/admin" component={Admin} />
          <Route path="/settings/security" component={SettingsSecurity} />
          <Route path="/settings/addresses">{() => <SettingsAddresses />}</Route>
          <Route path="/settings/ship-from">{() => <SettingsAddresses kind="ship_from" />}</Route>
          <Route path="/settings/delivery" component={MarketDeliverySettings} />
          <Route path="/settings/notifications" component={SettingsNotifications} />
          <Route path="/settings/preferences" component={SettingsPreferences} />
          <Route path="/settings/country-region" component={SettingsCountryRegion} />
          <Route path="/settings/help" component={SettingsHelp} />
          <Route path="/settings/payments" component={SettingsPayments} />
          <Route path="/settings/identity" component={SettingsIdentity} />
          <Route path="/settings/privacy" component={SettingsPrivacy} />
          <Route path="/settings/videos" component={SettingsVideos} />
          <Route path="/settings/analytics" component={SellerAnalytics} />
          <Route path="/settings" component={Settings} />
          <Route path="/my-drafts" component={MyDrafts} />
          <Route path="/bouillon" component={MyDrafts} />
          <Route path="/brouillon">
            {() => { setLocation("/my-drafts"); return null; }}
          </Route>
          <Route path="/support" component={Support} />
          <Route path="/support/:id" component={Support} />
          <Route path="/wallet" component={WalletPage} />
          <Route path="/commission-promo" component={CommissionPromo} />
          <Route path="/referral" component={ReferralProgramPage} />
          <Route path="/referral/history" component={ReferralHistoryPage} />
          <Route path="/wallet/history" component={WalletHistory} />
          <Route path="/subscription" component={SubscriptionPage} />
          <Route path="/agent" component={AgentDashboard} />
          <Route path="/chatbot" component={Chatbot} />
          <Route path="/calculator" component={CalculatorPage} />
          <Route path="/checkout/success" component={CheckoutSuccess} />
          <Route path="/kyc" component={KYCVerification} />
          <Route path="/settings/stripe-return" component={StripeOnboardReturn} />
          <Route path="/settings/stripe-refresh" component={StripeOnboardReturn} />
          <Route path="/privacy-policy" component={PrivacyPolicy} />
          <Route path="/terms" component={TermsOfService} />
          <Route path="/terms-of-service" component={TermsOfService} />
          <Route path="/about" component={About} />
          <Route path="/contact" component={Contact} />
          <Route path="/delete-account" component={DeleteAccount} />
          <Route path="/community-guidelines" component={CommunityGuidelines} />
          <Route path="/refund-policy" component={RefundPolicy} />
          <Route path="/seller-policy" component={SellerPolicy} />
          <Route path="/shipping-policy" component={ShippingPolicy} />
          <Route path="/cookies" component={Cookies} />
          <Route path="/safety" component={Safety} />
          <Route path="/trust-center" component={TrustCenter} />
          <Route path="/prohibited-items" component={ProhibitedItems} />
          <Route path="/content-policy" component={ContentPolicy} />
          <Route path="/report-abuse" component={ReportAbuse} />
          <Route path="/intellectual-property" component={IntellectualProperty} />
          <Route path="/data-deletion" component={DataDeletion} />
          <Route path="/eula" component={Eula} />
          <Route path="/dmca" component={Dmca} />
          <Route path="/accessibility" component={Accessibility} />
          <Route path="/help-center" component={HelpCenter} />
          <Route path="/faq" component={FAQ} />
          <Route path="/delivery/apply" component={ApplyForDriver} />
          <Route path="/delivery/deliveries" component={AvailableDeliveries} />
          <Route path="/delivery/job/:id" component={DriverJobDetail} />
          <Route path="/cart" component={Cart} />
          <Route path="/loans">
            {isNativeMobileApp() ? <RedirectHome /> : <LoanPage />}
          </Route>
          <Route path="/admin/loans" component={AdminLoanPanel} />
          <Route path="/admin/fraud" component={AdminFraudPanel} />
          <Route path="/credit-score">
            {isNativeMobileApp() ? <RedirectHome /> : <CreditScorePage />}
          </Route>
          <Route path="/delivery/tracking/:id" component={DeliveryTracking} />
          <Route path="/track/:trackingNumber" component={PublicTracking} />
          <Route path="/track" component={PublicTracking} />
          <Route path="/delivery/suspended" component={DriverSuspensionPage} />
          <Route path="/wallet/transfer" component={WalletTransfer} />
          <Route path="/flex-card/repay" component={FlexCardRepay} />
          <Route path="/bnpl" component={BNPLPage} />
          <Route path="/wallet/agents" component={AgentDirectory} />
          <Route path="/agents/apply" component={AgentApplication} />
          <Route path="/admin/vehicles" component={AdminVehiclePanel} />
          <Route path="/admin/drivers/live" component={AdminDriversLiveMap} />
          <Route path="/leaderboard" component={Leaderboard} />
          <Route path="/tv" component={isFlexaTvEnabled() ? FlexaTV : FlexaTvDisabled} />
          <Route path="/music" component={FlexaMusic} />
          <Route path="/music/upload" component={FlexaMusicUpload} />
          <Route path="/music/licensing-agreement" component={FlexaMusicLicensingAgreement} />
          <Route path="/music/earnings" component={FlexaMusicEarnings} />
          <Route path="/admin/music" component={AdminMusic} />
          <Route path="/admin/transactions" component={AdminTransactions} />
          <Route path="/admin/stripe-transactions" component={AdminStripeTransactions} />
          <Route path="/admin/moncash-transactions" component={AdminHaitiTransactions} />
          <Route path="/admin/vip-subscriptions" component={AdminVipSubscriptions} />
          <Route path="/admin/tv" component={isFlexaTvEnabled() ? AdminTV : FlexaTvDisabled} />
          <Route path="/admin/tv/programs/new" component={isFlexaTvEnabled() ? AdminTVProgramForm : FlexaTvDisabled} />
          <Route path="/admin/tv/programs/:id/edit" component={isFlexaTvEnabled() ? AdminTVProgramForm : FlexaTvDisabled} />
          <Route path="/admin/flex-card" component={AdminFlexCardUsers} />
          <Route path="/admin/broadcast" component={AdminBroadcastPage} />
          <Route path="/admin/broadcast-sms" component={AdminSmsBroadcastPage} />
          <Route path="/admin/push-notifications" component={AdminPushNotificationsPage} />
          <Route path="/admin/activity" component={AdminActivityPage} />
          <Route path="/admin/actions" component={AdminActionsPage} />
          
            {/* Restored vertical routes from main (P0 audit) */}
            <Route path="/dev/music-sponsored-ads-preview" component={MusicSponsoredAdsPreview} />
            <Route path="/categories/:slug" component={Search} />
            <Route path="/videos/profile/:id" component={VideoProfile} />
            <Route path="/booster/media" component={BoosterMediaReviews} />
            <Route path="/admin/more" component={AdminMore} />
            <Route path="/admin/users/:id" component={AdminUsers} />
            <Route path="/notifications/:id" component={NotificationDetail} />
            <Route path="/wholesale/admin/warehouses" component={WholesaleAdminWarehouses} />
            <Route path="/wholesale/admin/categories" component={WholesaleAdminCategories} />
            <Route path="/wholesale/admin/countries" component={WholesaleAdminCountries} />
            <Route path="/wholesale/admin/chats" component={WholesaleAdminChats} />
            <Route path="/wholesale/admin/reports" component={WholesaleAdminReports} />
            <Route path="/wholesale/admin/flags" component={WholesaleAdminFlags} />
            <Route path="/wholesale/seller/inventory" component={WholesaleSellerInventory} />
            <Route path="/wholesale/seller/drafts" component={WholesaleSellerDrafts} />
            <Route path="/wholesale/seller/archived" component={WholesaleSellerArchived} />
            <Route path="/wholesale/seller/media" component={WholesaleSellerMedia} />
            <Route path="/wholesale/seller/tiers" component={WholesaleSellerTiers} />
            <Route path="/wholesale/seller/hours" component={WholesaleSellerHours} />
            <Route path="/wholesale/seller/team" component={WholesaleSellerTeam} />
            <Route path="/wholesale/seller/analytics" component={WholesaleSellerAnalytics} />
            <Route path="/wholesale/seller/boost" component={WholesaleSellerBoost} />
            <Route path="/wholesale/seller/reviews" component={WholesaleSellerReviews} />
            <Route path="/wholesale/seller/documents" component={WholesaleSellerDocuments} />
            <Route path="/wholesale/seller/availability" component={WholesaleSellerAvailability} />
            <Route path="/wholesale/seller/profile" component={WholesaleSellerProfile} />
            <Route path="/wholesale/quotes/:id" component={WholesaleQuoteDetail} />
            <Route path="/wholesale/seller/quotations" component={WholesaleSellerQuotations} />
            <Route path="/wholesale/devis" component={WholesaleChatDevis} />
            <Route path="/wholesale/payments/:id" component={WholesalePaymentCheckout} />
            <Route path="/wholesale/terms" component={WholesaleTerms} />
            <Route path="/wholesale/orders/:id" component={WholesaleOrderDetail} />
            <Route path="/wholesale/orders" component={WholesaleOrdersHub} />
            <Route path="/wholesale/admin/commerce" component={WholesaleAdminCommerce} />
            <Route path="/wholesale/inquiries/:id" component={WholesaleInquiryDetail} />
            <Route path="/wholesale/deals" component={WholesaleDeals} />
            <Route path="/wholesale/recent" component={WholesaleRecent} />
            <Route path="/wholesale/compare" component={WholesaleCompare} />
            <Route path="/wholesale/map" component={WholesaleMap} />
            <Route path="/wholesale/city/:city" component={WholesaleCity} />
            <Route path="/wholesale/featured" component={WholesaleFeatured} />
            <Route path="/wholesale/pickup" component={WholesalePickup} />
            <Route path="/wholesale/verification" component={WholesaleVerification} />
            <Route path="/wholesale/disputes" component={WholesaleDisputes} />
            <Route path="/wholesale/blocked" component={WholesaleBlocked} />
            <Route path="/wholesale/admin/sellers" component={WholesaleAdminSellers} />
            <Route path="/wholesale/admin/products" component={WholesaleAdminProducts} />
            <Route path="/wholesale/admin" component={WholesaleAdmin} />
            <Route path="/wholesale/seller/products/:id/edit" component={WholesaleSellerEdit} />
            <Route path="/wholesale/seller/onboarding" component={WholesaleOnboarding} />
            <Route path="/wholesale/seller/dashboard" component={WholesaleSellerDashboard} />
            <Route path="/wholesale/seller/warehouse" component={WholesaleSellerWarehouse} />
            <Route path="/wholesale/seller/customers" component={WholesaleSellerCustomers} />
            <Route path="/wholesale/seller/inquiries" component={WholesaleSellerInquiries} />
            <Route path="/wholesale/seller/earnings" component={WholesaleSellerEarnings} />
            <Route path="/wholesale/seller/settings" component={WholesaleSellerSettings} />
            <Route path="/wholesale/seller/plans" component={WholesaleSellerPlans} />
            <Route path="/wholesale/seller" component={WholesaleSeller} />
            <Route path="/wholesale/stores/:id" component={WholesaleStore} />
            <Route path="/wholesale/warehouses" component={WholesaleWarehouses} />
            <Route path="/wholesale/country/:code" component={WholesaleCountry} />
            <Route path="/wholesale/categories/:slug" component={WholesaleCategory} />
            <Route path="/wholesale/categories" component={WholesaleCategories} />
            <Route path="/wholesale/favorites" component={WholesaleFavorites} />
            <Route path="/wholesale/inquiries" component={WholesaleInquiries} />
            <Route path="/wholesale/notifications" component={WholesaleNotifications} />
            <Route path="/wholesale/search" component={WholesaleSearch} />
            <Route path="/wholesale/help" component={WholesaleHelp} />
            <Route path="/wholesale/products/:id" component={WholesaleProduct} />
            <Route path="/wholesale" component={FlexaWholesale} />
            <Route path="/restaurant/owner/food-safety" component={RestaurantFoodSafetyQuiz} />
            <Route path="/restaurant/owner/identity" component={RestaurantIdentityVerification} />
            <Route path="/restaurant/owner/reservations" component={RestaurantReservations} />
            <Route path="/restaurant/owner/orders" component={RestaurantOrders} />
            <Route path="/restaurant/owner/menu" component={RestaurantDailyMenu} />
            <Route path="/restaurant/owner/dishes" component={RestaurantDishModels} />
            <Route path="/restaurant/owner/settings" component={RestaurantOwnerSettings} />
            <Route path="/restaurant/owner" component={RestaurantOwnerDashboard} />
            <Route path="/restaurant/add" component={RestaurantAdd} />
            <Route path="/restaurant/my-reservations" component={RestaurantMyReservations} />
            <Route path="/restaurant/my-orders" component={RestaurantMyOrders} />
            <Route path="/restaurant/checkout" component={RestaurantCheckout} />
            <Route path="/restaurant/cart" component={RestaurantCart} />
            <Route path="/restaurant/favorites" component={RestaurantFavorites} />
            <Route path="/restaurant/discover" component={() => <RestaurantDiscover />} />
            <Route path="/restaurant/map" component={RestaurantMapPage} />
            <Route path="/restaurant/restaurants" component={RestaurantCategoryPage} />
            <Route path="/restaurant/food-trucks" component={FoodTruckCategoryPage} />
            <Route path="/restaurant/home-kitchens" component={HomeKitchenCategoryPage} />
            <Route path="/restaurant/bakeries" component={BakeryCategoryPage} />
            <Route path="/restaurant/catering" component={CateringCategoryPage} />
            <Route path="/restaurant/:restaurantId/dish/:dishId" component={RestaurantDishDetail} />
            <Route path="/restaurant/:id" component={RestaurantDetail} />
            <Route path="/restaurant" component={FlexaRestaurant} />
            <Route path="/beauty/center/:businessId/services" component={BeautyCenterServices} />
            <Route path="/beauty/center/:businessId/staff" component={BeautyCenterStaff} />
            <Route path="/beauty/center/:businessId/calendar" component={BeautyCenterCalendar} />
            <Route path="/beauty/center/:businessId/portfolio" component={BeautyCenterPortfolio} />
            <Route path="/beauty/center/:businessId/revenue" component={BeautyCenterRevenue} />
            <Route path="/beauty/center/:businessId/reviews" component={BeautyCenterReviews} />
            <Route path="/beauty/center/:businessId/settings" component={BeautyCenterSettings} />
            <Route path="/beauty/center/:businessId" component={BeautyCenterDashboard} />
            <Route path="/beauty/center" component={BeautyCenterDashboard} />
            <Route path="/beauty/onboarding" component={BeautyOnboarding} />
            <Route path="/beauty/my-appointments" component={BeautyMyAppointments} />
            <Route path="/beauty/favorites" component={BeautyFavorites} />
            <Route path="/beauty/booking/:id" component={BeautyBookingConfirmation} />
            <Route path="/beauty/book/:id" component={BeautyBook} />
            <Route path="/beauty/service/:id" component={BeautyServiceDetail} />
            <Route path="/beauty/pro/:id" component={BeautyProfessionalDetail} />
            <Route path="/beauty/discover" component={BeautyDiscover} />
            <Route path="/beauty/map" component={BeautyMapPage} />
            <Route path="/beauty/categories" component={BeautyCategoriesPage} />
            <Route path="/beauty/c/:slug" component={BeautyCategoryBySlugPage} />
            <Route path="/beauty/studio" component={BeautyStudioCategoryPage} />
            <Route path="/beauty/barbershop" component={BarbershopCategoryPage} />
            <Route path="/beauty/:id" component={BeautyBusinessDetail} />
            <Route path="/beauty" component={SedureBeauty} />
            <Route path="/services/center/:businessId/services" component={ServicesCenterServices} />
            <Route path="/services/center/:businessId/staff" component={ServicesCenterStaff} />
            <Route path="/services/center/:businessId/calendar" component={ServicesCenterCalendar} />
            <Route path="/services/center/:businessId/portfolio" component={ServicesCenterPortfolio} />
            <Route path="/services/center/:businessId/revenue" component={ServicesCenterRevenue} />
            <Route path="/services/center/:businessId/quotes" component={ServicesCenterQuotes} />
            <Route path="/services/center/:businessId/reviews" component={ServicesCenterReviews} />
            <Route path="/services/center/:businessId/settings" component={ServicesCenterSettings} />
            <Route path="/services/center/:businessId" component={ServicesCenterDashboard} />
            <Route path="/services/center" component={ServicesCenterDashboard} />
            <Route path="/services/onboarding" component={ServicesOnboarding} />
            <Route path="/services/verification" component={ServicesVerification} />
            <Route path="/services/my-bookings" component={ServicesMyBookings} />
            <Route path="/services/my-quotes" component={ServicesMyQuotes} />
            <Route path="/services/quote" component={ServicesQuote} />
            <Route path="/services/favorites" component={ServicesFavorites} />
            <Route path="/services/safety" component={ServicesSafetyCenter} />
            <Route path="/services/bookings/:id/pins" component={ServicesBookingPins} />
            <Route path="/services/booking/:id" component={ServicesBookingConfirmation} />
            <Route path="/services/book/:id" component={ServicesBook} />
            <Route path="/services/service/:id" component={ServicesServiceDetail} />
            <Route path="/services/pro/:id" component={ServicesProfessionalDetail} />
            <Route path="/services/discover" component={ServicesDiscover} />
            <Route path="/services/map" component={ServicesMapPage} />
            <Route path="/services/categories" component={ServicesCategoriesPage} />
            <Route path="/services/c/:slug" component={ServicesCategoryBySlugPage} />
            <Route path="/services/studio" component={ServicesStudioRedirectPage} />
            <Route path="/services/barbershop" component={ServicesBarbershopRedirectPage} />
            <Route path="/services/digital/sell" component={DigitalServiceSell} />
            <Route path="/services/digital/devis" component={DigitalDevis} />
            <Route path="/services/digital/devis-pay" component={DigitalDevisPay} />
            <Route path="/services/digital/orders/:id" component={DigitalOrders} />
            <Route path="/services/digital/orders" component={DigitalOrders} />
            <Route path="/services/digital/:id" component={DigitalServiceDetail} />
            <Route path="/services/digital" component={DigitalServicesHome} />
            <Route path="/services/provider/:id" component={DigitalProviderProfile} />
            <Route path="/services/:id" component={ServicesBusinessDetail} />
            <Route path="/services" component={FlexaServices} />
            <Route path="/autoparts/merchant/edit-product/:id" component={AutopartsEditProductPage} />
            <Route path="/autoparts/merchant/add-product" component={AutopartsAddProductPage} />
            <Route path="/autoparts/add-product" component={AutopartsAddProductPage} />
            <Route path="/autoparts/merchant/inventory" component={AutopartsInventoryPage} />
            <Route path="/autoparts/merchant/:storeId/revenue" component={AutopartsMerchantRevenuePage} />
            <Route path="/autoparts/merchant/:storeId/reviews" component={AutopartsMerchantReviewsPage} />
            <Route path="/autoparts/merchant/edit" component={AutopartsEditStorePage} />
            <Route path="/autoparts/merchant" component={AutopartsMerchantDashboardPage} />
            <Route path="/autoparts/register/status" component={AutopartsRegisterStatusPage} />
            <Route path="/autoparts/register" component={AutopartsRegisterPage} />
            <Route path="/autoparts/verification" component={AutopartsVerificationPage} />
            <Route path="/admin/international-business-documents" component={AdminInternationalBusinessDocuments} />
            <Route path="/autoparts/orders/:id" component={AutopartsOrderDetailPage} />
            <Route path="/autoparts/orders" component={AutopartsMyOrdersPage} />
            <Route path="/autoparts/cart" component={AutopartsCartPage} />
            <Route path="/autoparts/merchant/requests" component={AutopartsSellerRequestsPage} />
            <Route path="/autoparts/favorites" component={AutopartsFavoritesPage} />
            <Route path="/autoparts/map" component={AutopartsMapPage} />
            <Route path="/autoparts/product/:id" component={AutopartsProductDetailPage} />
            <Route path="/autoparts/store/:id" component={AutopartsStoreDetailPage} />
            <Route path="/autoparts/stores" component={AutopartsStoresPage} />
            <Route path="/autoparts/categories" component={AutopartsCategoriesPage} />
            <Route path="/autoparts/request" component={AutopartsRequestPartPage} />
            <Route path="/autoparts/requests" component={AutopartsRequestsPage} />
            <Route path="/autoparts/garage" component={AutopartsGaragePage} />
            <Route path="/autoparts/compatibility" component={AutopartsCompatibilityPage} />
            <Route path="/autoparts/scan-results" component={AutopartsScanResultsPage} />
            <Route path="/autoparts" component={FlexaAutoparts} />
            <Route path="/smart-scan" component={SmartScanPage} />
            <Route path="/music/sponsored-ads" component={MusicSponsoredAds} />
            <Route path="/admin/restaurants/countries" component={AdminRestaurantCountries} />
            <Route path="/admin/restaurants" component={AdminRestaurants} />
            <Route path="/admin/beauty" component={AdminBeauty} />
            <Route path="/admin/services/live" component={AdminServicesLive} />
            <Route path="/admin/services" component={AdminServices} />
            <Route path="/admin/ai" component={AdminAiControl} />
            <Route path="/admin/home-banners" component={AdminHomeBanners} />
            <Route path="/admin/system-health" component={AdminSystemHealth} />
            <Route path="/admin/emergency" component={AdminEmergency} />
            <Route path="/admin/search" component={AdminGlobalSearch} />
            <Route path="/admin/access" component={AdminAccessCenter} />
            <Route path="/admin/mfa" component={AdminMfaSetup} />
            <Route path="/admin/finance" component={AdminFinanceReconciliation} />
            <Route path="/admin/delivery/live" component={AdminDeliveryLive} />
            <Route path="/admin/moderation/bulk" component={AdminBulkModeration} />
            <Route path="/admin/audit" component={AdminAuditExport} />
            <Route path="/admin/autoparts" component={AdminAutoparts} />
            <Route path="/admin/wholesale" component={WholesaleAdmin} />
<Route component={NotFound} />
        </Switch>
    </Suspense>
  );
  return (
    <Layout inlineRoutes={routes}>
      <DeliveryCodeAlert />
      {routes}
    </Layout>
  );
}

// ── Root router ───────────────────────────────────────────────────────────────
// The app renders IMMEDIATELY — no fullscreen spinner blocks the UI.
// Auth state loads in the background; pages handle the unauthenticated state
// gracefully (show skeleton / guest view) until the user data arrives.
function Router() {
  const music = useMusicStatus();
  const { user, isLoading, token: authToken } = useAuth();
  const [location, setLocation] = useLocation();
  const searchString = useSearch();
  useExpoPushToken();
  usePushNavigation(user, isLoading);

  // ── Send JWT to the native WebView shell ───────────────────────────────────
  // The native app (App.tsx) listens for AUTH_TOKEN messages so it can call
  // /api/push/expo-token directly — bypassing the window.__onExpoPushToken
  // timing window that caused the push token to never reach the database.
  useEffect(() => {
    const w = window as any;
    const postNative = (payload: Record<string, unknown>) => {
      if (typeof w.webkit?.messageHandlers?.flexaIAP?.postMessage === "function") {
        w.webkit.messageHandlers.flexaIAP.postMessage(payload);
      } else if (typeof w.ReactNativeWebView?.postMessage === "function") {
        w.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    };
    if (authToken && user?.id != null) {
      postNative({ type: "AUTH_TOKEN", token: authToken });
      if (Number.isSafeInteger(Number(user.id)) && Number(user.id) > 0) {
        postNative({ type: "IAP_IDENTIFY", userId: Number(user.id) });
      }
    } else if (!isLoading && !user) {
      postNative({ type: "IAP_LOGOUT" });
    }
  }, [authToken, isLoading, user]);

  // Register SW message listener so push notifications play a sound in-tab.
  useEffect(() => { initNotificationSound(); }, []);

  // Track browse paths + scroll so PDP Back can restore filters / position.
  const isFirstRender = useRef(true);
  const lastScrollRef = useRef(0);
  const prevFullPathRef = useRef(`${location}${searchString || ""}`);

  useEffect(() => {
    const pageScroller = document.querySelector<HTMLElement>("main.app-main-scroll");
    const readScroll = () => {
      if (pageScroller) return pageScroller.scrollTop;
      return window.scrollY || document.documentElement.scrollTop || 0;
    };
    lastScrollRef.current = readScroll();
    const onScroll = () => {
      lastScrollRef.current = readScroll();
    };
    pageScroller?.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      pageScroller?.removeEventListener("scroll", onScroll);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useEffect(() => {
    const pageScroller = document.querySelector<HTMLElement>("main.app-main-scroll");
    // wouter useSearch() includes the leading "?" when present.
    const nextFull = `${location}${searchString || ""}`;
    const prevFull = prevFullPathRef.current;
    const isBackNav = takeBackNavigation();

    // Flush the page we are leaving (with its last known scroll / query string).
    // Skip when this transition is PDP Back — consume() already updated the stack
    // and re-recording the left listing would create A↔B navigation loops.
    if (prevFull && prevFull !== nextFull && !isBackNav) {
      recordMarketplaceLocation(prevFull, lastScrollRef.current);
    }

    const restore = isFirstRender.current ? null : takeScrollRestore();

    // Re-seed the current page so a later PDP visit can return here
    // (same-listing entries are skipped by consumeMarketplaceBackPath).
    recordMarketplaceLocation(nextFull, restore ?? 0);

    prevFullPathRef.current = nextFull;

    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    // Query-only updates on the same pathname should keep scroll position.
    const prevPathname = (prevFull.split("?")[0] || prevFull);
    if (prevPathname === location && restore == null) {
      return;
    }

    const applyScroll = (top: number) => {
      if (pageScroller) {
        pageScroller.scrollTo({ top, left: 0, behavior: "auto" });
      }
      window.scrollTo({ top, left: 0, behavior: "instant" as ScrollBehavior });
    };

    if (restore != null) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => applyScroll(restore));
      });
      return;
    }

    applyScroll(0);
  }, [location, searchString]);

  // Redirect to profile completion only after auth has settled
  useEffect(() => {
    if (!isLoading && user && user.profileCompleted === false && location !== "/profile/edit") {
      setLocation("/profile/edit");
    }
  }, [user, isLoading, location, setLocation]);

  // Brief null guard: prevents a flash of the current page while the redirect
  // to /profile/edit is in flight (one render cycle after auth resolves).
  if (!isLoading && user && user.profileCompleted === false && location !== "/profile/edit") {
    return null;
  }

  if (/^\/(music(?:\/|$)|dev\/music-sponsored-ads-preview)/i.test(location)) {
    if (music === undefined) return null;
    if (!music) return <RedirectHome />;
  }
  return (
    <Switch>
      <Route path="/auth/login" component={Login} />
      <Route path="/auth/login-phone" component={LoginPhone} />
      <Route path="/login">
        {() => { setLocation("/auth/login"); return null; }}
      </Route>
      <Route path="/auth/register" component={Register} />
      <Route path="/auth/forgot-password" component={ForgotPassword} />
      <Route path="/auth/suspended" component={SuspendedScreen} />
      <Route path="/auth/set-new-password" component={SetNewPassword} />
      <Route path="/driver-selfie" component={DriverSelfieMobile} />
      {/* Public music share page — no auth, no Layout wrapper */}
      <Route path="/music/play/:id">
        {() => (
          <Suspense fallback={<div style={{ background: "#0a0a0a", minHeight: "100vh" }} />}>
            <MusicPublicPlayer />
          </Suspense>
        )}
      </Route>
      <Route>{() => <LayoutRoutes />}</Route>
    </Switch>
  );
}

// ── App root ──────────────────────────────────────────────────────────────────
function App() {
  const music = useMusicConfiguration();
  const UploadBoundary = music ? MusicUploadProvider : Fragment;
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <ThemeProvider storageKey="flexamarket_theme" defaultTheme="light">
          <AuthProvider>
            <ShoppingLocationProvider>
            <AdminCountryProvider>
            <AuthRequiredProvider>
            <VideoUploadCenter />
            <CartProvider>
            <FavoritesProvider>
            <VideoSavesProvider>
              <BroadcastProvider>
                  <HandoffInbox/>
                <UploadBoundary>
                  <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
                    <AuthIntentResume />
                    <Router />
                    <GlobalBroadcastPlayer />
                    {music && <Suspense fallback={null}><GlobalMusicPlayer />
                    {/* MUSIC-P0-005: mount sponsored break host at app root */}
                    <MusicSponsoredBreakHost /></Suspense>}
                  </WouterRouter>
                </UploadBoundary>
              </BroadcastProvider>
              <Toaster />
            </VideoSavesProvider>
            </FavoritesProvider>
            </CartProvider>
            </AuthRequiredProvider>
            </AdminCountryProvider>
            </ShoppingLocationProvider>
          </AuthProvider>
        </ThemeProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
