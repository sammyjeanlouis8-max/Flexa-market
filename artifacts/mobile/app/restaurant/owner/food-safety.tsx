import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { RestaurantShell } from "@/components/restaurant/RestaurantShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { fetchFoodSafetyQuiz, submitFoodSafetyQuiz } from "@/lib/restaurantApi";
import {
  FOOD_SAFETY_QUIZ_FALLBACK,
  localizeFoodSafetyQuiz,
  type FoodSafetyQuizQ,
} from "@/lib/restaurantFoodSafetyQuizI18n";
import { restaurantTheme as T } from "@/lib/restaurantTheme";

export default function OwnerFoodSafetyScreen() {
  const { t, lang } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const { rid } = useLocalSearchParams<{ rid?: string }>();
  const restaurantId = Number(rid) || 0;
  const [articleVersion, setArticleVersion] = useState("restaurant-food-safety-v1");
  const [rawQuestions, setRawQuestions] = useState<FoodSafetyQuizQ[]>(FOOD_SAFETY_QUIZ_FALLBACK);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [terms, setTerms] = useState(false);
  const [responsibility, setResponsibility] = useState(false);
  const [readDone, setReadDone] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [incorrect, setIncorrect] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  const tt = (key: string, fallback?: string) => {
    const v = t(key);
    if (v && v !== key) return v;
    return fallback || key;
  };

  const questions = useMemo(
    () => localizeFoodSafetyQuiz(rawQuestions, tt),
    // Re-localize when language or raw payload changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawQuestions, lang],
  );

  useEffect(() => {
    fetchFoodSafetyQuiz({ token })
      .then((data) => {
        if (data.articleVersion) setArticleVersion(data.articleVersion);
        if (data.questions?.length) setRawQuestions(data.questions as FoodSafetyQuizQ[]);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [token]);

  async function submit() {
    if (!restaurantId || !token) return;
    if (!terms || !responsibility || !readDone) {
      setResult(
        tt("restaurant_foodSafetyAckRequired", "Accept terms and food responsibility first."),
      );
      return;
    }
    setSubmitting(true);
    setResult(null);
    try {
      const res = await submitFoodSafetyQuiz(
        restaurantId,
        {
          articleVersion,
          answers,
          termsAccepted: terms,
          foodResponsibilityAccepted: responsibility,
        },
        { token },
      );
      if (res.passed) {
        setResult(tt("restaurant_foodSafetyPassed", `Passed (${res.score})`));
        setTimeout(() => router.replace(`/restaurant/owner?rid=${restaurantId}` as any), 800);
      } else {
        setIncorrect(res.incorrect || []);
        setResult(tt("restaurant_foodSafetyFailed", `Did not pass (${res.score}). Retry.`));
      }
    } catch (e: any) {
      setResult(e?.message || tt("restaurant_identitySubmitFailed", "Submit failed"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <RestaurantShell
      title={tt("restaurant_foodSafetyQuiz", "Food safety quiz")}
      subtitle={tt("restaurant_foodSafetySubtitle", "")}
    >
      {loading ? (
        <ActivityIndicator color={T.accent} />
      ) : (
        <>
          <Text style={styles.note}>
            {tt(
              "restaurant_driverPolicyNote",
              "Flexa Driver never transports restaurant food orders.",
            )}
          </Text>
          <Text style={styles.p}>
            {tt(
              "restaurant_foodSafetyTrainingBody",
              "Read hygiene, temperature, allergen, and delivery responsibility guidance, then complete the quiz.",
            )}
          </Text>
          <Pressable
            testID="auto-food-safety-ee04fd9b"
            style={styles.row}
            onPress={() => setReadDone((v) => !v)}
          >
            <Text style={{ fontSize: 18 }}>{readDone ? "☑" : "☐"}</Text>
            <Text style={styles.p}>
              {tt("restaurant_trainingRead", "I have read the food safety training")}
            </Text>
          </Pressable>

          {questions.map((q) => (
            <View key={q.id} style={styles.card}>
              <Text style={styles.title}>{q.prompt}</Text>
              {q.choices.map((c) => (
                <Pressable
                  testID="auto-food-safety-a475f3ec"
                  key={c.id}
                  style={[styles.choice, answers[q.id] === c.id && styles.choiceOn]}
                  onPress={() => setAnswers((a) => ({ ...a, [q.id]: c.id }))}
                >
                  <Text
                    style={[styles.choiceText, answers[q.id] === c.id && styles.choiceTextOn]}
                  >
                    {c.label}
                  </Text>
                </Pressable>
              ))}
              {incorrect.includes(q.id) ? (
                <Text style={styles.err}>{tt("restaurant_quizIncorrect", "Incorrect")}</Text>
              ) : null}
            </View>
          ))}

          <Pressable
            testID="auto-food-safety-4b2b99ab"
            style={styles.row}
            onPress={() => setTerms((v) => !v)}
          >
            <Text style={{ fontSize: 18 }}>{terms ? "☑" : "☐"}</Text>
            <Text style={styles.p}>
              {tt("restaurant_acceptTerms", "I accept the food safety terms")}
            </Text>
          </Pressable>
          <Pressable
            testID="auto-food-safety-b88d946c"
            style={styles.row}
            onPress={() => setResponsibility((v) => !v)}
          >
            <Text style={{ fontSize: 18 }}>{responsibility ? "☑" : "☐"}</Text>
            <Text style={styles.p}>
              {tt(
                "restaurant_foodResponsibilityAck",
                "I acknowledge food prep, packaging, allergens, and owner-managed delivery. Flexa Driver does not transport restaurant food.",
              )}
            </Text>
          </Pressable>

          <Pressable
            testID="auto-food-safety-e6b36137"
            style={[styles.btn, submitting && { opacity: 0.6 }]}
            disabled={submitting}
            onPress={() => void submit()}
          >
            <Text style={styles.btnText}>
              {submitting ? "…" : tt("restaurant_submitQuiz", "Submit quiz")}
            </Text>
          </Pressable>
          {result ? <Text style={styles.msg}>{result}</Text> : null}
        </>
      )}
    </RestaurantShell>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 12, color: T.accent, marginBottom: 8, lineHeight: 17 },
  p: { flex: 1, fontSize: 14, color: T.ink, lineHeight: 20, marginBottom: 8 },
  row: { flexDirection: "row", gap: 8, alignItems: "flex-start", marginBottom: 8 },
  card: {
    backgroundColor: T.white,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  title: { fontWeight: "800", color: T.ink, marginBottom: 8 },
  choice: {
    borderRadius: 12,
    padding: 10,
    marginBottom: 6,
    backgroundColor: T.mintSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: T.line,
  },
  choiceOn: { backgroundColor: T.accent, borderColor: T.accent },
  choiceText: { fontSize: 13, color: T.ink },
  choiceTextOn: { color: T.white, fontWeight: "700" },
  btn: {
    marginTop: 8,
    backgroundColor: T.accent,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  btnText: { color: T.white, fontWeight: "900" },
  msg: { marginTop: 10, color: T.accent, fontWeight: "700" },
  err: { color: "#b91c1c", marginTop: 6, fontSize: 12 },
});
