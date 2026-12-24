export function reviewNotice(lang: string) {
  const messages: Record<string, string[]> = {
    ht: [
      "Pwodwi ou a sou egzamen",
      "Felisitasyon! Nou resevwa pwodwi ou a. N ap verifye enfòmasyon yo. Nou prevwa voye rezilta a ba ou nan mwens pase 24 èdtan.",
    ],
    en: [
      "Your product is under review",
      "Congratulations! We received your product. We’re reviewing the details and expect to send you the result in less than 24 hours.",
    ],
    fr: [
      "Votre produit est en cours de vérification",
      "Félicitations ! Nous avons reçu votre produit. Nous vérifions les informations et prévoyons de vous communiquer le résultat dans moins de 24 heures.",
    ],
    es: [
      "Tu producto está en revisión",
      "¡Felicidades! Recibimos tu producto. Estamos revisando los detalles y esperamos comunicarte el resultado en menos de 24 horas.",
    ],
  };
  const [title, description] = messages[lang.slice(0, 2)] ?? messages.en!;
  return { title: title!, description: description! };
}
