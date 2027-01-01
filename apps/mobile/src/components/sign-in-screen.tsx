import { signInProblem } from "@kumo-toban/backend/convex/lib/signInProblem";
import { type ComponentRef, useRef, useState } from "react";
import { KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/button";
import { Logo } from "@/components/cloud";
import { CloudBank, frontClouds, sceneWidth } from "@/components/cloud-bank";
import { ServerControls } from "@/components/server-controls";
import { ServerForm } from "@/components/server-form";
import { fonts, Text, type } from "@/components/text";
import { canChooseServer } from "@/lib/server";
import { getAuthClient } from "@/lib/auth-client";
import { useColors } from "@/lib/colors";

const codeLength = 6;

/** Where the picture's parts sit, in the 402-wide drawing; the splash flies to the same places. */
export const signInScene = { edge: 352, sun: { x: 276, y: 202, r: 74 }, logo: { x: 24, size: 38 } };

/** Email, then the emailed code. The auth gate leaves this screen once the session lands. */
export function SignInScreen({ onConnect }: { onConnect?: (origin: string) => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [focused, setFocused] = useState(false);
  const [busy, setBusy] = useState<"send" | "verify">();
  const [error, setError] = useState<string>();
  const [resent, setResent] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  /** Over the keyboard there is room for the form, button and all, if the sky gives way. */
  function makeRoom() {
    if (focused) scroll.current?.scrollToEnd();
    else scroll.current?.scrollTo({ y: 0 });
  }

  /**
   * Runs one auth call and is never left busy: after a correct code the gate takes over, but if
   * the session never reaches Convex the screen must still let the person try again.
   */
  async function run(what: "send" | "verify", action: () => Promise<{ error: Parameters<typeof signInProblem>[0] | null }>) {
    setBusy(what);
    setError(undefined);
    let message: string | undefined;
    try {
      const result = await action();
      if (result.error) message = signInProblem(result.error);
    } catch {
      message = "Kumo could not be reached. Check your connection and try again.";
    }
    setError(message);
    setBusy(undefined);
    return !message;
  }

  async function sendCode() {
    const sent = await run("send", () => getAuthClient().emailOtp.sendVerificationOtp({ email: email.trim(), type: "sign-in" }));
    if (!sent) return;
    setCode("");
    setResent(step === "code");
    setStep("code");
  }

  async function verify(otp: string) {
    if (busy) return;
    const isIn = await run("verify", () => getAuthClient().signIn.emailOtp({ email: email.trim(), otp }));
    if (!isIn) setCode("");
  }

  const canSend = !busy && email.trim() !== "";
  const scale = width / sceneWidth;
  // Lower phones get less sky, so the field and its button stay on the page.
  const edge = Math.min(signInScene.edge * scale, height * 0.42);
  const { sun, logo } = signInScene;
  const r = sun.r * scale;
  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.screen, { backgroundColor: colors.surface }]}>
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        onLayout={makeRoom}
        onContentSizeChange={makeRoom}
        contentContainerStyle={{ paddingBottom: focused ? 16 : insets.bottom + 24 }}
      >
        <View style={[styles.sky, { height: edge, backgroundColor: colors.chrome }]}>
          {/* More sky, for when the page is pulled down. */}
          <View style={[styles.above, { backgroundColor: colors.chrome }]} />
          <View
            aria-hidden
            style={[
              styles.sun,
              { left: sun.x * scale - r, top: edge - (signInScene.edge - sun.y) * scale - r, width: r * 2, height: r * 2, borderRadius: r, backgroundColor: colors.sun },
            ]}
          />
          <CloudBank puffs={frontClouds} top={edge} scale={scale} color={colors.surface} />
          <View accessible accessibilityLabel="Kumo Toban" style={[styles.mark, { top: insets.top + 12, left: logo.x }]}>
            <Logo size={logo.size} />
            <Text variant="section">Kumo Toban</Text>
          </View>
        </View>
        <View style={[styles.form, { backgroundColor: colors.surface }]}>
          {onConnect ? (
            <ServerForm onConnect={onConnect} onFocusChange={setFocused} />
          ) : (
            <>
              <Text accessibilityRole="header" variant="largeTitle">
                {step === "email" ? "Sign in to Kumo" : "Check your email"}
              </Text>
              <Text color="text2" style={styles.lead}>
                {step === "email" ? (
                  canChooseServer
                    ? "Use your existing account. Sign in on the web first if you’re new to this server."
                    : "We email you a code, so there is no password."
                ) : (
                  <>
                    {canChooseServer ? "If you have an account, we sent a six-digit code to " : `We sent a ${resent ? "new " : ""}six-digit code to `}
                    <Text variant="uiMedium">{email.trim()}</Text>. It works for 5 minutes.
                  </>
                )}
              </Text>
              {step === "email" ? (
                <>
                  <Text variant="smallMedium" aria-hidden>
                    Email
                  </Text>
                  <TextInput
                    key="email"
                    accessibilityLabel="Email"
                    placeholder="you@example.com"
                    placeholderTextColor={colors.text3}
                    value={email}
                    onChangeText={setEmail}
                    onSubmitEditing={canSend ? sendCode : undefined}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    keyboardType="email-address"
                    textContentType="emailAddress"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="send"
                    editable={!busy}
                    style={[type.body, styles.input, { color: colors.text, borderColor: focused ? colors.text : colors.control }]}
                  />
                </>
              ) : (
                <View style={styles.code}>
                  {Array.from({ length: codeLength }, (_, i) => {
                    const isNext = focused && i === Math.min(code.length, codeLength - 1);
                    return (
                      <View key={i} aria-hidden style={[styles.digit, { borderColor: isNext ? colors.text : colors.control, borderWidth: isNext ? 2 : 1 }]}>
                        {code[i] ? (
                          <Text variant="title">{code[i]}</Text>
                        ) : (
                          isNext && <View style={[styles.caret, { backgroundColor: colors.sky }]} />
                        )}
                      </View>
                    );
                  })}
                  {/* The one real field, over the boxes that show it: typing, pasting and the code from Mail or Messages all land here. */}
                  <TextInput
                    key="code"
                    accessibilityLabel="Code"
                    value={code}
                    onChangeText={(text) => {
                      const digits = text.replace(/\D/g, "").slice(0, codeLength);
                      setCode(digits);
                      if (digits.length === codeLength && digits !== code) verify(digits);
                    }}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    autoComplete="one-time-code"
                    autoFocus
                    caretHidden
                    style={styles.codeInput}
                  />
                </View>
              )}
              {error && (
                <Text accessibilityRole="alert" variant="small" color="red">
                  {error}
                </Text>
              )}
              {step === "email" ? (
                <Button kind="primary" title="Email me a code" busy={busy === "send"} disabled={!canSend && !busy} onPress={sendCode} />
              ) : (
                <>
                  <Button
                    kind="primary"
                    title="Sign in"
                    busy={busy === "verify"}
                    disabled={busy !== "verify" && (!!busy || code.length !== codeLength)}
                    onPress={() => verify(code)}
                  />
                  <View style={styles.others}>
                    <Button title="Send a new code" disabled={!!busy} onPress={sendCode} />
                    <Button
                      title="Use another email"
                      disabled={!!busy}
                      onPress={() => {
                        setStep("email");
                        setCode("");
                        setResent(false);
                        setError(undefined);
                      }}
                    />
                  </View>
                </>
              )}
              <ServerControls signedOut />
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  above: { position: "absolute", left: 0, right: 0, top: -1000, height: 1000 },
  sky: { zIndex: 0 },
  sun: { position: "absolute" },
  mark: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 10 },
  // Over the clouds' lower halves.
  form: { gap: 14, paddingTop: 72, paddingHorizontal: 24 },
  lead: { marginTop: -6, marginBottom: 10 },
  input: { minHeight: 52, borderWidth: 1.5, borderRadius: 14, borderCurve: "continuous", paddingHorizontal: 16, lineHeight: undefined },
  code: { flexDirection: "row", gap: 8 },
  digit: { flex: 1, height: 58, borderRadius: 14, borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
  caret: { width: 2, height: 24, borderRadius: 1 },
  codeInput: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, color: "transparent", fontFamily: fonts.regular, fontSize: 22 },
  others: { flexDirection: "row", justifyContent: "center", gap: 4 },
});
