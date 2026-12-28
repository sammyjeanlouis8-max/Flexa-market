export type SellerVerificationLocale = {
  addPhoto?: string;
  bizDocType?: string;
  businessAddressAutoparts?: string;
  emailOk?: string;
  phoneNeeded?: string;
  skippingBiz?: string;
  viewTerms?: string;
  alreadyVerified?: string;
  bizSkipped?: string;
  businessAddressBeauty?: string;
  businessAddressServices?: string;
  emailNeeded?: string;
  gpsDenied?: string;
  gpsUnsupported?: string;
  identityStatus?: string;
  phoneOk?: string;
  submitted?: string;
  badgeIdentity: string;
  badgeBusiness: string;
  badgeWarehouse: string;
  badgeStore: string;
  requiredSection: string;
  optionalBizSection: string;
  optional: string;
  optionalBizHint: string;
  individual: string;
  registeredBusiness: string;
  entityType: string;
  legalFullName: string;
  dateOfBirth: string;
  phone: string;
  email: string;
  country: string;
  tradeName: string;
  businessAddress: string;
  latitude: string;
  longitude: string;
  captureGps: string;
  reuseKyc: string;
  idType: string;
  idDocument: string;
  selfie: string;
  uploadDocument: string;
  takePhoto: string;
  skipForNow: string;
  addLater: string;
  acceptTerms: string;
  confirmCommercial: string;
  submit: string;
  missingTitle: string;
  autopartsTitle: string;
  autopartsSubtitle: string;
  servicesTitle: string;
  servicesSubtitle: string;
  digitalNoPhysical: string;
  adminTitle: string;
  adminSubtitle: string;
  pendingReview: string;
  documentsHint: string;
  missing: {
    legalFullName: string;
    dateOfBirth: string;
    minimumAge18: string;
    phone: string;
    phoneVerified: string;
    emailVerified: string;
    countryOfResidence: string;
    tradeName: string;
    businessAddress: string;
    gpsLocation: string;
    idDocument: string;
    selfie: string;
    termsAccepted: string;
    commercialActivityConfirmed: string;
  };
};

export const sellerVerificationEn: SellerVerificationLocale = {
  badgeIdentity: "Identity Verified",
  badgeBusiness: "Business Verified",
  badgeWarehouse: "Warehouse Verified",
  badgeStore: "Store Verified",
  requiredSection: "Required identity information",
  optionalBizSection: "Commercial documents",
  optional: "Optional",
  optionalBizHint:
    "Not required to complete identity verification or activate your seller account. Individual Sellers are never required to form an LLC.",
  individual: "Individual Seller",
  registeredBusiness: "Registered Business",
  entityType: "Activity type",
  legalFullName: "Full legal name",
  dateOfBirth: "Date of birth",
  phone: "Verified phone",
  email: "Verified email",
  country: "Country of residence",
  tradeName: "Trade name",
  businessAddress: "Business / warehouse address",
  latitude: "GPS latitude",
  longitude: "GPS longitude",
  captureGps: "Use current GPS location",
  reuseKyc: "Reuse my approved Flexa Market identity verification (ID + selfie).",
  idType: "ID document type",
  idDocument: "Valid ID document",
  selfie: "Verification selfie",
  uploadDocument: "Upload Document",
  takePhoto: "Take Photo",
  skipForNow: "Skip for Now",
  addLater: "Add Later",
  acceptTerms: "I accept the Terms of Service.",
  confirmCommercial: "I confirm that I conduct commercial activity and the information provided is accurate.",
  submit: "Submit",
  missingTitle: "Missing required fields",
  autopartsTitle: "Seller identity verification",
  autopartsSubtitle: "Required for Flexa Autoparts sellers. Business documents are optional.",
  servicesTitle: "Provider identity verification",
  servicesSubtitle:
    "Reuse your Flexa identity when already verified. Digital providers do not need a shop address or GPS.",
  digitalNoPhysical: "Digital services: physical shop address and GPS are not required.",
  adminTitle: "International Business Document Settings",
  adminSubtitle: "Super Admin catalog — changes apply without a new mobile build.",
  pendingReview: "Identities needing extra review",
  documentsHint: "Complete identity verification below. You can also open the dedicated verification page.",
  missing: {
    legalFullName: "Full legal name",
    dateOfBirth: "Date of birth",
    minimumAge18: "Must be at least 18 years old",
    phone: "Phone number",
    phoneVerified: "Verified phone number",
    emailVerified: "Verified email",
    countryOfResidence: "Country of residence",
    tradeName: "Trade name",
    businessAddress: "Business or warehouse address",
    gpsLocation: "GPS location",
    idDocument: "Valid ID document",
    selfie: "Verification selfie",
    termsAccepted: "Terms acceptance",
    commercialActivityConfirmed: "Commercial activity confirmation",
  },
  addPhoto: "Add photo",
  bizDocType: "Document type for your country",
  businessAddressAutoparts: "Business / store address",
  emailOk: "Email on account",
  phoneNeeded: "Verify your phone in account settings first.",
  skippingBiz: "Skipping optional commercial documents.",
  viewTerms: "View terms",
  alreadyVerified: "Your Flexa identity is already verified (including restaurant). No new ID or selfie is required for digital Services.",
  bizSkipped: "Business documents skipped. You can add them later.",
  businessAddressBeauty: "Business / studio address",
  businessAddressServices: "Business address",
  emailNeeded: "Add a verified email to your account.",
  gpsDenied: "Could not read GPS. Allow location access or enter coordinates.",
  gpsUnsupported: "Geolocation is not available on this device.",
  identityStatus: "Identity status",
  phoneOk: "Phone verified",
  submitted: "Submitted.",
};

export const sellerVerificationFr: SellerVerificationLocale = {
  ...sellerVerificationEn,
  badgeIdentity: "Identité vérifiée",
  badgeBusiness: "Entreprise vérifiée",
  badgeWarehouse: "Entrepôt vérifié",
  badgeStore: "Magasin vérifié",
  requiredSection: "Informations d’identité obligatoires",
  optionalBizSection: "Documents commerciaux",
  optional: "Facultatif",
  optionalBizHint:
    "Non obligatoire pour terminer la vérification d’identité ou activer le compte vendeur. Les vendeurs individuels n’ont pas besoin de créer une LLC.",
  individual: "Vendeur individuel",
  registeredBusiness: "Entreprise enregistrée",
  entityType: "Type d’activité",
  legalFullName: "Nom légal complet",
  dateOfBirth: "Date de naissance",
  phone: "Téléphone vérifié",
  email: "E-mail vérifié",
  country: "Pays de résidence",
  tradeName: "Nom commercial",
  businessAddress: "Adresse du commerce / entrepôt",
  latitude: "Latitude GPS",
  longitude: "Longitude GPS",
  captureGps: "Utiliser la position GPS actuelle",
  reuseKyc: "Réutiliser ma vérification d’identité Flexa Market déjà approuvée (pièce + selfie).",
  idType: "Type de pièce d’identité",
  idDocument: "Pièce d’identité valide",
  selfie: "Selfie de vérification",
  uploadDocument: "Téléverser un document",
  takePhoto: "Prendre une photo",
  skipForNow: "Passer pour l’instant",
  addLater: "Ajouter plus tard",
  acceptTerms: "J’accepte les conditions générales.",
  confirmCommercial: "Je confirme mon activité commerciale et l’exactitude des informations.",
  submit: "Envoyer",
  missingTitle: "Champs obligatoires manquants",
  autopartsTitle: "Vérification d’identité vendeur",
  autopartsSubtitle: "Obligatoire pour Flexa Autoparts. Documents commerciaux facultatifs.",
  adminTitle: "Paramètres des documents commerciaux internationaux",
  adminSubtitle: "Catalogue Super Admin — sans nouveau build mobile.",
  pendingReview: "Identités à vérifier manuellement",
  documentsHint: "Complétez la vérification d’identité ci-dessous.",
  missing: {
    legalFullName: "Nom légal complet",
    dateOfBirth: "Date de naissance",
    minimumAge18: "Âge minimum 18 ans",
    phone: "Numéro de téléphone",
    phoneVerified: "Téléphone vérifié",
    emailVerified: "E-mail vérifié",
    countryOfResidence: "Pays de résidence",
    tradeName: "Nom commercial",
    businessAddress: "Adresse commerciale ou entrepôt",
    gpsLocation: "Localisation GPS",
    idDocument: "Pièce d’identité",
    selfie: "Selfie de vérification",
    termsAccepted: "Acceptation des conditions",
    commercialActivityConfirmed: "Confirmation d’activité commerciale",
  },
  addPhoto: "Ajouter une photo",
  bizDocType: "Type de document pour votre pays",
  businessAddressAutoparts: "Adresse de l’entreprise / du magasin",
  emailOk: "E-mail du compte",
  phoneNeeded: "Vérifiez d’abord votre téléphone dans les paramètres du compte.",
  skippingBiz: "Documents commerciaux facultatifs ignorés.",
  viewTerms: "Voir les conditions",
  alreadyVerified: "Votre identité Flexa est déjà vérifiée (y compris restaurant). Aucune nouvelle pièce d’identité ni selfie n’est requis pour les Services numériques.",
  bizSkipped: "Documents commerciaux ignorés. Vous pourrez les ajouter plus tard.",
  businessAddressBeauty: "Adresse de l’entreprise / du studio",
  businessAddressServices: "Adresse de l’entreprise",
  emailNeeded: "Ajoutez un e-mail vérifié à votre compte.",
  gpsDenied: "Impossible de lire le GPS. Autorisez la localisation ou saisissez les coordonnées.",
  gpsUnsupported: "La géolocalisation n’est pas disponible sur cet appareil.",
  identityStatus: "Statut de l’identité",
  phoneOk: "Téléphone vérifié",
  submitted: "Envoyé.",
};

export const sellerVerificationHt: SellerVerificationLocale = {
  ...sellerVerificationEn,
  badgeIdentity: "Idantite verifye",
  badgeBusiness: "Biznis verifye",
  badgeWarehouse: "Depo verifye",
  badgeStore: "Magazen verifye",
  requiredSection: "Enfòmasyon idantite obligatwa",
  optionalBizSection: "Dokiman komèsyal",
  optional: "Opsyonèl",
  optionalBizHint:
    "Pa obligatwa pou fini verifikasyon idantite oswa aktive kont vandè. Vandè endividyèl pa bezwen kreye LLC.",
  individual: "Vandè endividyèl",
  registeredBusiness: "Biznis anrejistre",
  entityType: "Kalite aktivite",
  legalFullName: "Non legal konplè",
  dateOfBirth: "Dat nesans",
  phone: "Telefòn verifye",
  email: "Imèl verifye",
  country: "Peyi rezidans",
  tradeName: "Non komèsyal",
  businessAddress: "Adrès biznis / depo",
  latitude: "Latitid GPS",
  longitude: "Longitid GPS",
  captureGps: "Itilize pozisyon GPS aktyèl",
  reuseKyc: "Reitilize verifikasyon idantite Flexa Market ki deja apwouve (ID + selfie).",
  idType: "Kalite pyès idantite",
  idDocument: "Pyès idantite valid",
  selfie: "Selfie verifikasyon",
  uploadDocument: "Telechaje dokiman",
  takePhoto: "Pran foto",
  skipForNow: "Sote pou kounye a",
  addLater: "Ajoute pita",
  acceptTerms: "Mwen aksepte kondisyon jeneral yo.",
  confirmCommercial: "Mwen konfime aktivite komèsyal mwen epi enfòmasyon yo kòrèk.",
  submit: "Soumèt",
  missingTitle: "Chan obligatwa manke",
  autopartsTitle: "Verifikasyon idantite vandè",
  autopartsSubtitle: "Obligatwa pou Flexa Autoparts. Dokiman komèsyal yo opsyonèl.",
  adminTitle: "Paramèt dokiman komèsyal entènasyonal",
  adminSubtitle: "Katalòg Super Admin — san nouvo build mobil.",
  pendingReview: "Idantite ki bezwen revizyon manyèl",
  documentsHint: "Konplete verifikasyon idantite a anba a.",
  missing: {
    legalFullName: "Non legal konplè",
    dateOfBirth: "Dat nesans",
    minimumAge18: "Laj minimòm 18 an",
    phone: "Nimewo telefòn",
    phoneVerified: "Telefòn verifye",
    emailVerified: "Imèl verifye",
    countryOfResidence: "Peyi rezidans",
    tradeName: "Non komèsyal",
    businessAddress: "Adrès biznis oswa depo",
    gpsLocation: "Lokalizasyon GPS",
    idDocument: "Pyès idantite",
    selfie: "Selfie verifikasyon",
    termsAccepted: "Akseptasyon kondisyon",
    commercialActivityConfirmed: "Konfimasyon aktivite komèsyal",
  },
  addPhoto: "Ajoute foto",
  bizDocType: "Tip dokiman pou peyi w la",
  businessAddressAutoparts: "Adrès biznis / magazen",
  emailOk: "Imèl ki sou kont lan",
  phoneNeeded: "Verifye telefòn ou nan paramèt kont lan anvan.",
  skippingBiz: "N ap sote dokiman komèsyal opsyonèl yo.",
  viewTerms: "Gade kondisyon yo",
  alreadyVerified: "Idantite Flexa ou a deja verifye (ansanm ak restoran). Pa bezwen nouvo ID ni selfie pou Sèvis dijital yo.",
  bizSkipped: "Ou sote dokiman biznis yo. Ou ka ajoute yo pita.",
  businessAddressBeauty: "Adrès biznis / estidyo",
  businessAddressServices: "Adrès biznis",
  emailNeeded: "Ajoute yon imèl verifye sou kont ou.",
  gpsDenied: "Nou pa ka li GPS la. Pèmèt aksè lokalizasyon an oswa antre kowòdone yo.",
  gpsUnsupported: "Jeolokalizasyon pa disponib sou aparèy sa a.",
  identityStatus: "Estati idantite",
  phoneOk: "Telefòn verifye",
  submitted: "Voye.",
};

export const sellerVerificationEs: SellerVerificationLocale = {
  ...sellerVerificationEn,
  badgeIdentity: "Identidad verificada",
  badgeBusiness: "Negocio verificado",
  badgeWarehouse: "Almacén verificado",
  badgeStore: "Tienda verificada",
  requiredSection: "Información de identidad obligatoria",
  optionalBizSection: "Documentos comerciales",
  optional: "Opcional",
  optionalBizHint:
    "No es obligatorio para completar la verificación de identidad ni activar la cuenta. Los vendedores individuales no deben crear una LLC.",
  individual: "Vendedor individual",
  registeredBusiness: "Negocio registrado",
  entityType: "Tipo de actividad",
  legalFullName: "Nombre legal completo",
  dateOfBirth: "Fecha de nacimiento",
  phone: "Teléfono verificado",
  email: "Correo verificado",
  country: "País de residencia",
  tradeName: "Nombre comercial",
  businessAddress: "Dirección del negocio / almacén",
  latitude: "Latitud GPS",
  longitude: "Longitud GPS",
  captureGps: "Usar ubicación GPS actual",
  reuseKyc: "Reutilizar mi verificación de identidad de Flexa Market aprobada (ID + selfie).",
  idType: "Tipo de documento de identidad",
  idDocument: "Documento de identidad válido",
  selfie: "Selfie de verificación",
  uploadDocument: "Subir documento",
  takePhoto: "Tomar foto",
  skipForNow: "Omitir por ahora",
  addLater: "Añadir más tarde",
  acceptTerms: "Acepto los términos y condiciones.",
  confirmCommercial: "Confirmo mi actividad comercial y la exactitud de la información.",
  submit: "Enviar",
  missingTitle: "Campos obligatorios faltantes",
  autopartsTitle: "Verificación de identidad del vendedor",
  autopartsSubtitle: "Obligatoria para Flexa Autoparts. Documentos comerciales opcionales.",
  adminTitle: "Configuración de documentos comerciales internacionales",
  adminSubtitle: "Catálogo Super Admin — sin nuevo build móvil.",
  pendingReview: "Identidades que requieren revisión extra",
  documentsHint: "Complete la verificación de identidad a continuación.",
  missing: {
    legalFullName: "Nombre legal completo",
    dateOfBirth: "Fecha de nacimiento",
    minimumAge18: "Edad mínima 18 años",
    phone: "Número de teléfono",
    phoneVerified: "Teléfono verificado",
    emailVerified: "Correo verificado",
    countryOfResidence: "País de residencia",
    tradeName: "Nombre comercial",
    businessAddress: "Dirección comercial o almacén",
    gpsLocation: "Ubicación GPS",
    idDocument: "Documento de identidad",
    selfie: "Selfie de verificación",
    termsAccepted: "Aceptación de términos",
    commercialActivityConfirmed: "Confirmación de actividad comercial",
  },
  addPhoto: "Añadir foto",
  bizDocType: "Tipo de documento para tu país",
  businessAddressAutoparts: "Dirección del negocio / tienda",
  emailOk: "Correo de la cuenta",
  phoneNeeded: "Primero verifica tu teléfono en los ajustes de la cuenta.",
  skippingBiz: "Omitiendo documentos comerciales opcionales.",
  viewTerms: "Ver términos",
  alreadyVerified: "Tu identidad de Flexa ya está verificada (incluido restaurante). No se requiere nueva identificación ni selfie para Servicios digitales.",
  bizSkipped: "Documentos comerciales omitidos. Puedes añadirlos más tarde.",
  businessAddressBeauty: "Dirección del negocio / estudio",
  businessAddressServices: "Dirección del negocio",
  emailNeeded: "Añade un correo verificado a tu cuenta.",
  gpsDenied: "No se pudo leer el GPS. Permite el acceso a la ubicación o ingresa las coordenadas.",
  gpsUnsupported: "La geolocalización no está disponible en este dispositivo.",
  identityStatus: "Estado de identidad",
  phoneOk: "Teléfono verificado",
  submitted: "Enviado.",
};
