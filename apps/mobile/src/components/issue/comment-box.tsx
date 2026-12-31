import { api } from "@kumo-toban/backend/convex/_generated/api";
import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { mediaBlockHtml } from "@kumo-toban/backend/convex/lib/commentMedia";
import { useMutation, useQuery } from "convex/react";
import { File } from "expo-file-system";
import { Image } from "expo-image";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import * as Network from "expo-network";
import { SymbolView } from "expo-symbols";
import { type ComponentRef, type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Keyboard, LayoutAnimation, Platform, Pressable, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Avatar } from "@/components/avatar";
import { CheckRow, matches } from "@/components/check-row";
import { type Issue, useHandoffs } from "@/components/issue/handoffs";
import { Text, type } from "@/components/text";
import { Toast } from "@/components/toast";
import { useColors } from "@/lib/colors";
import { commentHtml, type Mention, mentionQuery } from "@/lib/comment-html";
import { alertError, errorMessage } from "@/lib/errors";

type Photo = { uri: string; width: number; height: number; name: string };

const maxEdge = 2048;
// As many as MCP and upload links allow.
const maxPhotos = 8;

/**
 * The bar at the bottom of an issue: the comment box, and beside it the button that hands
 * the issue on, which makes room once you write.
 */
export function IssueBar({ issue, onSent }: { issue: Issue; onSent: () => void }) {
  const colors = useColors();
  const { next, moveTo } = useHandoffs(issue);
  const [writing, setWriting] = useState(false);
  const [moving, setMoving] = useState(false);
  const box = useRef<ComponentRef<typeof View>>(null);
  const lift = useKeyboardLift(box);
  const handOn = next && !writing && (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={next.label}
      accessibilityState={{ disabled: moving }}
      disabled={moving}
      onPress={async () => {
        setMoving(true);
        await moveTo(next.state);
        setMoving(false);
      }}
      style={({ pressed }) => [styles.handOn, !issue.canComment && styles.wide, { backgroundColor: colors.sun, opacity: moving || pressed ? 0.7 : 1 }]}
    >
      <SymbolView name={{ ios: "arrow.right", android: "arrow_forward" }} size={16} weight="semibold" tintColor={colors.onSun} />
      <Text tight variant="uiStrong" color="onSun" numberOfLines={1} style={styles.handOnLabel}>
        {next.label}
      </Text>
    </Pressable>
  );
  if (!issue.canComment && !next) return null;
  return (
    <View>
      {/* Over the page, so it doesn't push it up. Outside the SafeAreaView, whose height leaves out its inset. */}
      <View pointerEvents="box-none" style={styles.toast}>
        <Toast issueId={issue._id} />
      </View>
      <SafeAreaView
        ref={box}
        // Android's tabs already end the page above the gesture line.
        edges={Platform.OS === "ios" ? { bottom: "maximum" } : []}
        style={[styles.bar, { paddingBottom: lift + 8, backgroundColor: colors.surface }]}
      >
        {issue.canComment ? (
          <CommentBox issueId={issue._id} workspaceId={issue.workspaceId} onSent={onSent} onWriting={setWriting}>
            {handOn}
          </CommentBox>
        ) : (
          <View style={styles.row}>{handOn}</View>
        )}
      </SafeAreaView>
    </View>
  );
}

/**
 * The comment box: text, @mentions of workspace members, and photos. Photos are shrunk to a
 * JPEG on the phone and uploaded inline, like the web editor's images (no attachments row). A failed
 * send keeps the draft. `children` is what stands beside it while nobody is writing.
 */
export function CommentBox({
  issueId,
  workspaceId,
  onSent,
  onWriting,
  children,
}: {
  issueId: Id<"issues">;
  workspaceId: Id<"workspaces">;
  onSent: () => void;
  /** Someone started or stopped writing: the field has focus, or a draft in it. */
  onWriting: (writing: boolean) => void;
  children?: ReactNode;
}) {
  const colors = useColors();
  const members = useQuery(api.members.list, { workspaceId });
  const generateUploadUrl = useMutation(api.attachments.generateUploadUrl);
  const resolveStorageUrl = useMutation(api.attachments.resolveStorageUrl);
  const create = useMutation(api.comments.create);
  const [text, setText] = useState("");
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [sending, setSending] = useState(false);
  const [focused, setFocused] = useState(false);

  const query = mentionQuery(text);
  const suggestions =
    query === null
      ? []
      : (members ?? [])
          .flatMap((member) => (member.user ? [member.user] : []))
          .filter((person) => matches(query, person.name, person.email))
          // Names first: everyone's email can match on the company's domain, and only four fit.
          .sort((a, b) => Number(matches(query, b.name)) - Number(matches(query, a.name)) || a.name.localeCompare(b.name))
          .slice(0, 4);
  const empty = !text.trim() && photos.length === 0;
  const writing = focused || !empty || sending;
  useEffect(() => onWriting(writing), [writing, onWriting]);

  function mention(person: { _id: Id<"users">; name: string }) {
    setText(`${text.slice(0, text.length - (query ?? "").length - 1)}@${person.name} `);
    setMentions([...mentions, { id: person._id, name: person.name }]);
  }

  function addPhoto() {
    Alert.alert("Add photo", undefined, [
      { text: "Take photo", onPress: () => pick("camera") },
      { text: "Choose from library", onPress: () => pick("library") },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function pick(from: "camera" | "library") {
    try {
      if (from === "camera" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
        Alert.alert("Camera access is off", "Allow camera access in Settings to take photos.");
        return;
      }
      const result =
        from === "camera"
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"] })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              allowsMultipleSelection: true,
              selectionLimit: maxPhotos - photos.length,
            });
      if (result.canceled) return;
      const picked = result.assets.map(({ uri, width, height, fileName }) => ({
        uri,
        width,
        height,
        // Saved as JPEG whatever it was (often HEIC, which Chrome can't show).
        name: `${fileName?.replace(/\.[^.]*$/, "") || "photo"}.jpg`,
      }));
      setPhotos((current) => [...current, ...picked].slice(0, maxPhotos));
    } catch {
      Alert.alert(from === "camera" ? "Couldn't open the camera" : "Couldn't open your photos");
    }
  }

  /** One photo: long edge at most 2048 px, as JPEG, into storage; then its inline <img>, as MCP writes it. */
  async function upload(photo: Photo) {
    const context = ImageManipulator.manipulate(photo.uri);
    const resized =
      Math.max(photo.width, photo.height) > maxEdge
        ? context.resize(photo.width >= photo.height ? { width: maxEdge } : { height: maxEdge })
        : context;
    const jpeg = await (await resized.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    const file = new File(jpeg.uri);
    // The bytes as the POST body, as the web sends them; in the foreground, as the box waits for it.
    const response = await file.upload(await generateUploadUrl({ issueId }), {
      headers: { "Content-Type": "image/jpeg" },
      sessionType: "foreground",
    });
    if (response.status !== 200) throw new Error(`Upload failed: ${response.status}`);
    const { storageId } = JSON.parse(response.body) as { storageId: Id<"_storage"> };
    const url = await resolveStorageUrl({ issueId, storageId });
    if (!url) throw new Error("Upload failed: no URL");
    return mediaBlockHtml(url, photo.name, "image/jpeg", file.size);
  }

  async function send() {
    setSending(true);
    try {
      let media = "";
      try {
        for (const photo of photos) media += await upload(photo);
      } catch (error) {
        // An upload that failed offline is an alert, not a crash report; any other failure is reported.
        const network = await Network.getNetworkStateAsync().catch(() => null);
        if (network?.isConnected === false || network?.isInternetReachable === false) {
          Alert.alert("Couldn't send the comment", errorMessage(error));
        } else {
          alertError("Couldn't send the comment", error);
        }
        return;
      }
      await create({ issueId, body: commentHtml(text, mentions) + media });
      setText("");
      setMentions([]);
      setPhotos([]);
      onSent();
    } catch (error) {
      alertError("Couldn't send the comment", error);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      {suggestions.length > 0 && (
        <View style={styles.suggestions}>
          {suggestions.map((person) => (
            <CheckRow key={person._id} label={person.name} detail={person.email} checked={false} onPress={() => mention(person)}>
              <Avatar person={person} size={32} solid />
            </CheckRow>
          ))}
        </View>
      )}
      {photos.length > 0 && (
        <View style={styles.photos}>
          {photos.map((photo, index) => (
            <View key={photo.uri}>
              <Image source={{ uri: photo.uri }} contentFit="cover" style={styles.thumb} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Photo ${index + 1}, remove`}
                disabled={sending}
                hitSlop={8}
                onPress={() => setPhotos(photos.filter((other) => other !== photo))}
                style={[styles.remove, { backgroundColor: colors.text }]}
              >
                <SymbolView name={{ ios: "xmark", android: "close" }} size={10} weight="bold" tintColor={colors.surface} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      <View style={styles.row}>
        <View style={[styles.field, { backgroundColor: colors.raised, borderColor: focused ? colors.control : colors.line }]}>
          {writing && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add photo"
              disabled={sending || photos.length >= maxPhotos}
              onPress={addPhoto}
              style={styles.button}
            >
              <SymbolView name={{ ios: "photo", android: "add_photo_alternate" }} size={21} tintColor={colors.text2} />
            </Pressable>
          )}
          <TextInput
            accessibilityLabel="Comment"
            placeholder="Write a comment"
            placeholderTextColor={colors.text2}
            multiline
            editable={!sending}
            value={text}
            onChangeText={setText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={[type.body, styles.input, !writing && styles.idle, { color: colors.text }]}
          />
          {writing && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send comment"
              accessibilityState={{ disabled: empty || sending }}
              disabled={empty || sending}
              onPress={send}
              style={styles.button}
            >
              {sending ? (
                <ActivityIndicator accessibilityLabel="Sending" color={colors.text2} />
              ) : (
                <View style={[styles.send, { backgroundColor: empty ? colors.hover : colors.text }]}>
                  <SymbolView name={{ ios: "arrow.up", android: "arrow_upward" }} size={16} weight="bold" tintColor={empty ? colors.text3 : colors.surface} />
                </View>
              )}
            </Pressable>
          )}
        </View>
        {children}
      </View>
    </>
  );
}

/**
 * How far the open keyboard overlaps `view`'s bottom edge. The screen isn't resized for it (iOS, and
 * Android edge-to-edge), so the box pads itself up by this much.
 */
function useKeyboardLift(view: RefObject<ComponentRef<typeof View> | null>) {
  const [lift, setLift] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    // Moves with the keyboard on iOS, as KeyboardAvoidingView does; Android reports no duration.
    const animate = (duration: number) =>
      duration && LayoutAnimation.configureNext({ duration, update: { duration, type: LayoutAnimation.Types.keyboard } });
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", ({ endCoordinates, duration }) =>
      view.current?.measureInWindow((_x, y, _width, height) => {
        animate(duration);
        setLift(Math.max(0, y + height - endCoordinates.screenY));
      }),
    );
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", ({ duration }) => {
      animate(duration);
      setLift(0);
    });
    return () => {
      show.remove();
      hide.remove();
    };
  }, [view]);
  return lift;
}

const styles = StyleSheet.create({
  bar: { paddingTop: 8, paddingHorizontal: 12, gap: 8 },
  toast: { position: "absolute", left: 12, right: 12, bottom: "100%", paddingBottom: 4 },
  // CheckRow brings its own margin.
  suggestions: { marginHorizontal: -8 },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  thumb: { width: 64, height: 64, borderRadius: 10 },
  remove: { position: "absolute", top: -4, right: -4, width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  field: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 25,
    boxShadow: "0 2px 8px rgba(13, 26, 36, 0.08)",
  },
  input: { flex: 1, maxHeight: 132, lineHeight: 21, paddingTop: 13, paddingBottom: 13 },
  idle: { paddingHorizontal: 18 },
  button: { width: 46, height: 48, alignItems: "center", justifyContent: "center" },
  send: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  handOn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 50,
    maxWidth: "60%",
    paddingHorizontal: 18,
    borderRadius: 25,
    boxShadow: "0 2px 8px rgba(13, 26, 36, 0.14)",
  },
  handOnLabel: { flexShrink: 1 },
  wide: { flex: 1, maxWidth: "100%" },
});
