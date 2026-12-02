import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  SafeAreaView,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  useWindowDimensions,
  NativeSyntheticEvent,
  TextInputSelectionChangeEventData,
} from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  Stop,
  Rect,
  Path,
  Circle,
} from 'react-native-svg';
import * as Clipboard from 'expo-clipboard';
import {
  requestRecordingPermissionsAsync,
  useAudioRecorder,
  RecordingPresets,
} from 'expo-audio';

import { KeyboardLayout, NativeSelection, StoredLine } from '../../types';
import { editorReducer, initialEditorState, rangeOf } from './reducer';
import { styles } from './styles';
import { graphemeCount, inferCursorFromDiff } from '../../utils/unicode';
import { loadLines, makeLine } from '../../storage';
import { useDebouncedSave } from '../../hooks/useDebouncedSave';
import { searchLines } from '../../utils/search';
import { computeKeyWidth, hitSlopFor, KEY_HEIGHT } from '../../utils/dimensions';
import { colors } from '../../utils/colors';
import { KHMER_KEYBOARD_LAYERS } from '../../utils/khmer';
import { ENGLISH_ROWS_LOWER, ENGLISH_PUNCTUATION_ROW } from '../../utils/english';
import { NUMBER_KEYBOARD_LAYERS } from '../../utils/numbers';
import { SYMBOL_KEYBOARD_LAYERS } from '../../utils/symbols';
import { SIGIL_CATEGORIES } from '../../utils/sigils';
import LanguageSelector from '../LanguageSelector';
import { KEI_LANGUAGES } from '../../utils/languages';
import { useKiStatus } from '../../ki/useKiStatus';

export default function KeiMasterApp() {
  const { status: kiStatus, refresh: refreshKi } = useKiStatus();
  const [showKei, setShowKei] = useState(true);
  const [isNight, setIsNight] = useState(true);

  const theme = isNight ? {
    bg: '#071426', panel: '#0b1b32', surface: '#102b49',
    border: '#155e75', text: '#e0faff', muted: '#94a3b8',
    accent: '#22d3ee', key: '#164e63', keyBorder: '#67e8f9',
    mod: '#312e81', modBorder: '#a5b4fc', input: '#0b223d',
    enter: '#0369a1', editorStart: '#102b49',
    editorMid: '#0b1b32', editorEnd: '#11113a',
  } : {
    bg: '#edf6ff', panel: '#f8fbff', surface: '#ffffff',
    border: '#bfdbfe', text: '#16324f', muted: '#64748b',
    accent: '#0284c7', key: '#dbeafe', keyBorder: '#60a5fa',
    mod: '#e0e7ff', modBorder: '#818cf8', input: '#ffffff',
    enter: '#0284c7', editorStart: '#eff8ff',
    editorMid: '#ffffff', editorEnd: '#e0f2fe',
  };
  const [lines, setLines] = useState<StoredLine[]>([]);
  const [linesLoaded, setLinesLoaded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [keyboardLayout, setKeyboardLayout] = useState<KeyboardLayout>('khmer');
  const [shiftOn, setShiftOn] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [selMode, setSelMode] = useState(false);
  const [showAdvancedBar, setShowAdvancedBar] = useState(false);
  const [showSigilBoard, setShowSigilBoard] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(0);
  const [showControlKeys, setShowControlKeys] = useState(false);
  const [editorFocused, setEditorFocused] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  const { width: windowWidth } = useWindowDimensions();
  const [editor, dispatch] = useReducer(editorReducer, initialEditorState);

  const inputRef = useRef<TextInput>(null);
  const searchInputRef = useRef<TextInput>(null);
  const { start: selStart, end: selEnd } = rangeOf(editor);

  // "Last known synced value" — an incoming native event that matches
  // what we last pushed to the TextInput is a genuine echo and is
  // dropped; anything else is a real native-driven change.
  const lastSyncedTextRef = useRef(editor.text);
  const lastSyncedSelectionRef = useRef<NativeSelection>({ start: selStart, end: selEnd });
  useEffect(() => {
    lastSyncedTextRef.current = editor.text;
    lastSyncedSelectionRef.current = { start: selStart, end: selEnd };
  });

  const saveStatus = useDebouncedSave(lines, linesLoaded);

  useEffect(() => {
    (async () => {
      setLines(await loadLines());
      setLinesLoaded(true);
    })();
  }, []);

  const ensureEditorFocus = useCallback(() => {
    if (!editorFocused) inputRef.current?.focus();
  }, [editorFocused]);

  const dispatchWithFocus = useCallback((action: Parameters<typeof dispatch>[0]) => {
    ensureEditorFocus();
    dispatch(action);
  }, [ensureEditorFocus]);

  const handleMicrophonePress = useCallback(async () => {
    try {
      if (isRecording) {
        await audioRecorder.stop();
        setIsRecording(false);
        return;
      }

      const permission = await requestRecordingPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          'ត្រូវការការអនុញ្ញាត',
          'KEI ត្រូវការសិទ្ធិប្រើមីក្រូហ្វូន ដើម្បីថតសំឡេង។',
        );
        return;
      }

      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      setIsRecording(true);
    } catch (error) {
      setIsRecording(false);
      console.error('KEI microphone error:', error);
      Alert.alert(
        'មិនអាចប្រើមីក្រូហ្វូន',
        'សូមពិនិត្យសិទ្ធិមីក្រូហ្វូន និងសាកល្បងម្តងទៀត។',
      );
    }
  }, [audioRecorder, isRecording]);

  const handleAddLine = () => {
    if (editor.text.trim() === '') return;
    if (editingId !== null) {
      setLines((prev) => prev.map((l) => (l.id === editingId ? { ...l, text: editor.text, updatedAt: Date.now() } : l)));
      setEditingId(null);
    } else {
      setLines((prev) => [...prev, makeLine(editor.text)]);
    }
    dispatch({ type: 'CLEAR', now: Date.now() });
  };

  const handleLoadLine = (line: StoredLine) => {
    dispatchWithFocus({ type: 'LOAD_LINE', text: line.text });
    setEditingId(line.id);
  };

  const handleCancelEdit = useCallback(() => {
    setEditingId(null);
    dispatch({ type: 'LOAD_LINE', text: '' });
  }, []);

  // CLR always ends any active edit too — otherwise it only wiped the
  // text box while leaving editingId set, and the next Add silently
  // saved over the wrong line.
  const handleClearKey = useCallback(() => {
    if (editingId !== null) handleCancelEdit();
    else dispatch({ type: 'CLEAR', now: Date.now() });
  }, [editingId, handleCancelEdit]);

  const handleDeleteLine = (line: StoredLine) => {
    Alert.alert('លុបបន្ទាត់', 'តើអ្នកចង់លុបបន្ទាត់នេះមែនទេ?', [
      { text: 'បោះបង់', style: 'cancel' },
      {
        text: 'លុប',
        style: 'destructive',
        onPress: () => {
          setLines((prev) => prev.filter((l) => l.id !== line.id));
          if (editingId === line.id) handleCancelEdit();
        },
      },
    ]);
  };

  const onNativeChangeText = (t: string) => {
    if (t === lastSyncedTextRef.current) return;
    const inferredCaret = inferCursorFromDiff(lastSyncedTextRef.current, t);
    dispatch({ type: 'SET_TEXT_FROM_NATIVE', text: t, caret: inferredCaret, now: Date.now() });
  };
  const onNativeSelectionChange = (e: NativeSyntheticEvent<TextInputSelectionChangeEventData>) => {
    const { start, end } = e.nativeEvent.selection;
    const synced = lastSyncedSelectionRef.current;
    if (start === synced.start && end === synced.end) return;
    dispatch({ type: 'SET_SELECTION_NATIVE', selection: { start, end } });
  };

  const handleKeyPress = useCallback((char: string) => {
    let out = char;
    if (keyboardLayout === 'english' && (capsLockOn || shiftOn)) out = char.toUpperCase();
    dispatchWithFocus({ type: 'INSERT', text: out, now: Date.now() });
    if (shiftOn && !capsLockOn) setShiftOn(false);
  }, [keyboardLayout, capsLockOn, shiftOn, dispatchWithFocus]);

  const handleLanguageChange = useCallback((id: string) => {
    const lang = KEI_LANGUAGES.find((l) => l.id === id);
    if (!lang) return;
    setKeyboardLayout(lang.code === 'km' ? 'khmer' : 'english');
  }, []);

  const handleCopy = async () => {
    const { start, end } = rangeOf(editor);
    if (start === end) return;
    try { await Clipboard.setStringAsync(editor.text.slice(start, end)); } catch (e) { console.warn('Copy failed', e); }
  };
  const handleCut = async () => {
    const { start, end } = rangeOf(editor);
    if (start === end) return;
    try {
      await Clipboard.setStringAsync(editor.text.slice(start, end));
      dispatchWithFocus({ type: 'DELETE_BACKWARD', now: Date.now() });
    } catch (e) { console.warn('Cut failed', e); }
  };
  const handlePaste = async () => {
    try {
      const clip = await Clipboard.getStringAsync();
      if (clip) dispatchWithFocus({ type: 'INSERT', text: clip, now: Date.now() });
    } catch (e) { console.warn('Paste failed', e); }
  };

  const currentRows: string[][] = useMemo(() => {
    if (keyboardLayout === 'khmer') return shiftOn ? KHMER_KEYBOARD_LAYERS.shift : KHMER_KEYBOARD_LAYERS.base;
    if (keyboardLayout === 'english') return [...ENGLISH_ROWS_LOWER, ENGLISH_PUNCTUATION_ROW];
    if (keyboardLayout === 'numbers') return [...NUMBER_KEYBOARD_LAYERS.arabic, ...NUMBER_KEYBOARD_LAYERS.khmer];
    return [SYMBOL_KEYBOARD_LAYERS.basic];
  }, [keyboardLayout, shiftOn]);

  const keyWidth = useMemo(() => {
    const maxRowLen = Math.max(...currentRows.map((r) => r.length), 1);
    return computeKeyWidth(windowWidth, maxRowLen);
  }, [currentRows, windowWidth]);
  const keyHitSlop = useMemo(() => hitSlopFor(Math.min(keyWidth, KEY_HEIGHT)), [keyWidth]);

  const filteredLines = useMemo(() => searchLines(lines, searchQuery), [lines, searchQuery]);
  const hasSelection = selStart !== selEnd;

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.flexFill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Text onPress={refreshKi} style={{ fontSize: 12, textAlign: 'center', padding: 4, color: kiStatus === 'online' ? '#22c55e' : kiStatus === 'offline' ? '#ef4444' : '#94a3b8' }}>
          KI: {kiStatus}
        </Text>
        <Text onPress={() => setShowKei((v) => !v)} style={{ fontSize: 12, textAlign: 'center', padding: 4, color: '#38bdf8' }}>
          {showKei ? '⌨ លាក់ក្តារចុច KEI' : '⌨ បង្ហាញក្តារចុច KEI'}
        </Text>
        <View style={styles.searchContainer}>
          <TextInput
            ref={searchInputRef}
            style={styles.searchInput}
            placeholder="🔍 ស្វែងរកកូដ ឬអត្ថបទ..."
            placeholderTextColor={colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            accessibilityLabel="ស្វែងរក"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              style={styles.searchClearBtn}
              onPress={() => setSearchQuery('')}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="សម្អាតការស្វែងរក"
            >
              <Text style={styles.searchClearText}>✕</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={[
          styles.displayArea,
          {
            backgroundColor: theme.panel,
            borderColor: theme.border,
            shadowColor: theme.accent,
          },
        ]}>
          <View pointerEvents="none" style={styles.editorSvgLayer}>
            <Svg
              width="100%"
              height="100%"
              viewBox="0 0 400 800"
              preserveAspectRatio="none"
            >
              <Defs>
                <LinearGradient
                  id="keiEditorGradient"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <Stop offset="0%" stopColor={theme.editorStart} />
                  <Stop offset="48%" stopColor={theme.editorMid} />
                  <Stop offset="100%" stopColor={theme.editorEnd} />
                </LinearGradient>
              </Defs>

              <Rect
                x="0"
                y="0"
                width="400"
                height="800"
                rx="18"
                fill="url(#keiEditorGradient)"
              />

              <Path
                d="M0 100 Q100 20 210 75 T400 35"
                stroke={theme.accent}
                strokeWidth="1.5"
                opacity="0.22"
                fill="none"
              />

              <Path
                d="M0 680 Q120 590 240 665 T400 610"
                stroke={isNight ? "#818cf8" : "#60a5fa"}
                strokeWidth="1.5"
                opacity="0.18"
                fill="none"
              />

              <Circle cx="350" cy="110" r="48"
                stroke={isNight ? "#38bdf8" : "#0284c7"} strokeWidth="1" opacity="0.13" fill="none" />
              <Circle cx="350" cy="110" r="32"
                stroke={isNight ? "#67e8f9" : "#38bdf8"} strokeWidth="1" opacity="0.18" fill="none" />
              <Circle cx="35" cy="700" r="55"
                stroke="#818cf8" strokeWidth="1" opacity="0.12" fill="none" />
            </Svg>
          </View>
          <View style={styles.headerRow}>
            <Text style={styles.headerIndicator}>
              📊 KEI | {lines.length} lines {saveStatus === 'saving' ? '· ការរក្សាទុក…' : saveStatus === 'error' ? '· ⚠️ រក្សាទុកបរាជ័យ' : ''}
            </Text>
            {hasSelection && (
              <Text style={styles.selIndicator}>✂️ {graphemeCount(editor.text.slice(selStart, selEnd))} selected</Text>
            )}
          </View>
          {filteredLines.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyStateText}>
                {lines.length === 0 ? 'មិនទាន់មានទិន្នន័យទេ — សូមវាយបញ្ចូលខាងក្រោម' : 'រកមិនឃើញលទ្ធផលត្រូវនឹងការស្វែងរក'}
              </Text>
            </View>
          ) : (
            <FlatList
              data={filteredLines}
              keyExtractor={(item) => item.id}
              renderItem={({ item, index }) => (
                <View style={[styles.lineRow, editingId === item.id && styles.lineRowEditing]}>

                  <TouchableOpacity
                    style={styles.lineTapArea}
                    onPress={() => handleLoadLine(item)}
                    accessibilityRole="button"
                    accessibilityLabel={`កែសម្រួលបន្ទាត់ទី ${index + 1}`}
                  >

                    <Text style={styles.lineNum}>{index + 1}:</Text>
                    <Text style={styles.lineText}>{item.text}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.lineDeleteBtn}
                    onPress={() => handleDeleteLine(item)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityRole="button"
                    accessibilityLabel={`លុបបន្ទាត់ទី ${index + 1}`}
                  >
                    <Text style={styles.lineDeleteText}>🗑️</Text>
                  </TouchableOpacity>
                </View>
              )}
              style={styles.listView}
            />
          )}
        </View>

        {showAdvancedBar && (
          <View style={styles.advancedToolbar}>
            <View style={styles.cmdRowWrap}>
              {['ESC', 'CTRL', 'ALT'].map((item) => (
                <TouchableOpacity
                  key={item}
                  style={styles.cmdButton}
                  onPress={() => dispatchWithFocus({ type: 'INSERT', text: `[${item}]`, now: Date.now() })}
                  accessibilityRole="button"
                >
                  <Text style={styles.cmdText}>{item}</Text>
                </TouchableOpacity>
              ))}

            </View>
            <Text style={styles.toolbarNote}>ESC / CTRL / ALT — command layer ពិតប្រាកដ គ្រោងទុកសម្រាប់ជំហានបន្ទាប់</Text>
          </View>
        )}

        {showSigilBoard && (
          <View style={styles.sigilBoard}>
            <Text style={styles.sigilHeader}>#KHOEM-SOKSIVUTHA - AI-369-400-401</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sigilScroll}>
              {SIGIL_CATEGORIES.map((sigil) => (
                <TouchableOpacity
                  key={sigil.id}
                  style={styles.sigilCard}
                  onPress={() => dispatchWithFocus({ type: 'INSERT', text: `[${sigil.title}]`, now: Date.now() })}
                  accessibilityRole="button"
                  accessibilityLabel={sigil.title}
                >
                  <Text style={styles.sigilIcon}>{sigil.icon}</Text>
                  <Text style={styles.sigilTitle}>{sigil.title}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {editingId !== null && (
          <View style={styles.editingBanner}>
            <Text style={styles.editingBannerText}>✏️ កំពុងកែសម្រួលបន្ទាត់</Text>
            <TouchableOpacity onPress={handleCancelEdit} accessibilityRole="button" accessibilityLabel="បោះបង់ការកែសម្រួល">
              <Text style={styles.editingBannerCancel}>បោះបង់</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={[
          styles.inputContainer,
          {
            backgroundColor: theme.input,
            borderColor: theme.border,
          },
        ]}>
          <TextInput
            ref={inputRef}
            style={[
              styles.textInput,
              { color: theme.text },
            ]}
            placeholder="វាយបញ្ចូលកូដ ឬអត្ថបទថ្មីនៅទីនេះ..."
            placeholderTextColor={theme.muted}
            value={editor.text}
            onChangeText={onNativeChangeText}
            onSelectionChange={onNativeSelectionChange}
            selection={{ start: selStart, end: selEnd }}
            onFocus={() => setEditorFocused(true)}
            onBlur={() => setEditorFocused(false)}
            showSoftInputOnFocus={!showKei}
            disableFullscreenUI
            autoCorrect={false}
            spellCheck={false}
            scrollEnabled
            multiline
            accessibilityLabel="ប្រអប់វាយអត្ថបទ"
          />
          <TouchableOpacity
            style={[
              styles.addButton,
              {
                backgroundColor: theme.enter,
                borderColor: theme.accent,
              },
            ]}
            onPress={handleAddLine}
            accessibilityRole="button"
            accessibilityLabel={editingId !== null ? 'រក្សាទុកការកែសម្រួល' : 'បញ្ចូលបន្ទាត់ថ្មី'}
          >
            <Text style={[styles.addText, { color: "#ffffff" }]}>{editingId !== null ? 'រក្សាទុក ✓' : 'បញ្ចូល (+)'}</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.keyboardContainer, !showKei && { display: 'none' }]}>
          <View style={styles.langBar}>
            {([
              ['khmer', '🇰🇭 ខ្មែរ'],
              ['english', '🇺🇸 EN'],
              ['numbers', '🔢 123'],
              ['symbols', '# Sym'],
            ] as [KeyboardLayout, string][]).map(([lang, label]) => (
              <TouchableOpacity
                key={lang}
                style={[styles.langBtn, keyboardLayout === lang && styles.activeLang]}
                onPress={() => setKeyboardLayout(lang)}
                accessibilityRole="button"
              >
                <Text style={styles.langText}>{label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[
                styles.langBtn,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.accent,
                  borderWidth: 1,
                },
              ]}
              onPress={() => setIsNight((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={isNight ? 'ប្ដូរទៅពន្លឺថ្ងៃ' : 'ប្ដូរទៅពន្លឺយប់'}
            >
              <Text style={[styles.langText, { color: theme.text }]}>
                {isNight ? '☀️ Day' : '🌙 Night'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
            style={[styles.langBtn, zoomLevel > 0 && styles.activeLang]}
            onPress={() => setZoomLevel((v) => (v + 1) % 4)}
            accessibilityRole="button"
            accessibilityLabel="ពង្រីកអក្សរលើក្ដារចុច"
            accessibilityState={{ selected: zoomLevel > 0 }}
          >
            <Text style={styles.langText}>
              🔍 {zoomLevel === 0 ? 'ពង្រីក' : `×${zoomLevel + 1}`}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
              style={[styles.langBtn, styles.selBtn, selMode && styles.activeSel]}
              onPress={() => setSelMode((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel="របៀបជ្រើសរើសអត្ថបទ"
              accessibilityState={{ selected: selMode }}
            >
              <Text style={styles.langText}>🔀 SEL {selMode ? 'ON' : 'OFF'}</Text>
            </TouchableOpacity>
          <TouchableOpacity
            style={[styles.langBtn, showControlKeys && styles.activeLang]}
            onPress={() => setShowControlKeys((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={showControlKeys ? "លាក់ប៊ូតុងបញ្ជា" : "បង្ហាញប៊ូតុងបញ្ជា"}
            accessibilityState={{ selected: showControlKeys }}
          >
            <Text style={styles.langText}>
              ⌨️ {showControlKeys ? 'លាក់' : 'បញ្ជា'}
            </Text>
          </TouchableOpacity>
                      <LanguageSelector onChange={handleLanguageChange} />
          </View>



          {currentRows.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.keyRowWrap}>
              {row.map((char, charIndex) => (
                <TouchableOpacity
                  key={`${rowIndex}-${charIndex}-${char}`}
                  style={[
                    styles.keyFixed,
                    {
                      width: keyWidth,
                      backgroundColor: theme.key,
                      borderColor: theme.keyBorder,
                      shadowColor: theme.accent,
                    },
                  ]}
                  hitSlop={keyHitSlop}
                  onPress={() => handleKeyPress(char)}
                  accessibilityRole="button"
                  accessibilityLabel={char}
                >
                  <Text
                    style={[
                      styles.keyText,
                      {
                        fontSize: 20 + zoomLevel * 10,
                        lineHeight: 24 + zoomLevel * 12,
                      },
                    ]}
                  >
                    {keyboardLayout === 'english' && (shiftOn || capsLockOn)
                      ? char.toUpperCase()
                      : char}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          ))}

          {showControlKeys && (
          <>
          <View style={styles.keyRow}>
            <TouchableOpacity style={[
              styles.key, styles.modKey,
              { backgroundColor: theme.mod, borderColor: theme.modBorder },
              shiftOn && styles.activeLang,
            ]} onPress={() => setShiftOn((v) => !v)} accessibilityRole="button" accessibilityLabel="Shift" accessibilityState={{ selected: shiftOn }}>
              <Text
              style={[
                styles.keyTextSmall,
                {
                  fontSize: 10 + zoomLevel * 3,
                  color: theme.text,
                },
              ]}
            >
              ⇧ Shift
            </Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key, styles.modKey,
              { backgroundColor: theme.mod, borderColor: theme.modBorder },
              capsLockOn && styles.activeLang,
            ]} onPress={() => setCapsLockOn((v) => !v)} accessibilityRole="button" accessibilityLabel="Caps lock" accessibilityState={{ selected: capsLockOn }}>
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>⇪ Caps</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
                styles.key, styles.modKey,
                { backgroundColor: theme.mod, borderColor: theme.modBorder },
              ]} onPress={() => dispatchWithFocus({ type: 'INSERT', text: '  ', now: Date.now() })} accessibilityRole="button" accessibilityLabel="Tab">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>↹ Tab</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'HOME', extend: selMode })} accessibilityRole="button" accessibilityLabel="Home">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>↤ Home</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'END', extend: selMode })} accessibilityRole="button" accessibilityLabel="End">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>↦ End</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.keyRow}>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'DOC_HOME', extend: selMode })} accessibilityRole="button" accessibilityLabel="ដើមឯកសារ">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>⇞ Doc Start</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'MOVE_WORD_LEFT', extend: selMode })} accessibilityRole="button" accessibilityLabel="ពាក្យខាងឆ្វេង">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>⇤ Word</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'MOVE_WORD_RIGHT', extend: selMode })} accessibilityRole="button" accessibilityLabel="ពាក្យខាងស្តាំ">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>Word ⇥</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'DOC_END', extend: selMode })} accessibilityRole="button" accessibilityLabel="ចុងឯកសារ">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>Doc End ⇟</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.keyRow}>
            <TouchableOpacity style={[
              styles.key,
              {
                backgroundColor: theme.key,
                borderColor: theme.keyBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'MOVE_LEFT', extend: selMode })} accessibilityRole="button" accessibilityLabel="ឆ្វេង">
              <Text style={[styles.keyText, { color: theme.text }]}>←</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              {
                backgroundColor: theme.key,
                borderColor: theme.keyBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'MOVE_VERTICAL', direction: -1, extend: selMode })} accessibilityRole="button" accessibilityLabel="ឡើងលើ">
              <Text style={[styles.keyText, { color: theme.text }]}>↑</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              {
                backgroundColor: theme.key,
                borderColor: theme.keyBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'MOVE_VERTICAL', direction: 1, extend: selMode })} accessibilityRole="button" accessibilityLabel="ចុះក្រោម">
              <Text style={[styles.keyText, { color: theme.text }]}>↓</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              {
                backgroundColor: theme.key,
                borderColor: theme.keyBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'MOVE_RIGHT', extend: selMode })} accessibilityRole="button" accessibilityLabel="ស្តាំ">
              <Text style={[styles.keyText, { color: theme.text }]}>→</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'DELETE_FORWARD', now: Date.now() })} accessibilityRole="button" accessibilityLabel="លុបខាងមុខ">
              <Text style={[styles.keyText, { color: theme.text }]}>⌦</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'DELETE_BACKWARD', now: Date.now() })} accessibilityRole="button" accessibilityLabel="លុបខាងក្រោយ">
              <Text style={[styles.keyText, { color: theme.text }]}>⌫</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.keyRow}>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'DELETE_WORD_BACKWARD', now: Date.now() })} accessibilityRole="button" accessibilityLabel="លុបពាក្យខាងក្រោយ">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>⌫ Word</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'DELETE_WORD_FORWARD', now: Date.now() })} accessibilityRole="button" accessibilityLabel="លុបពាក្យខាងមុខ">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>Word ⌦</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]}
              onPress={() => dispatchWithFocus({ type: 'UNDO' })}
              disabled={editor.past.length === 0}
              accessibilityRole="button"
              accessibilityLabel="Undo"
              accessibilityState={{ disabled: editor.past.length === 0 }}
            >
              <Text style={[styles.keyTextSmall, editor.past.length === 0 && styles.disabledText]}>↶ Undo</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]}
              onPress={() => dispatchWithFocus({ type: 'REDO' })}
              disabled={editor.future.length === 0}
              accessibilityRole="button"
              accessibilityLabel="Redo"
              accessibilityState={{ disabled: editor.future.length === 0 }}
            >
              <Text style={[styles.keyTextSmall, editor.future.length === 0 && styles.disabledText]}>↷ Redo</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.keyRow}>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={handleCopy} accessibilityRole="button" accessibilityLabel="ចម្លង">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>Copy</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={handleCut} accessibilityRole="button" accessibilityLabel="កាត់">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>Cut</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={handlePaste} accessibilityRole="button" accessibilityLabel="បិទភ្ជាប់">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>Paste</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={() => dispatchWithFocus({ type: 'SELECT_ALL' })} accessibilityRole="button" accessibilityLabel="ជ្រើសរើសទាំងអស់">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>SELECT ALL</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
              styles.key,
              styles.modKey,
              {
                backgroundColor: theme.mod,
                borderColor: theme.modBorder,
                shadowColor: theme.accent,
              },
            ]} onPress={handleClearKey} accessibilityRole="button" accessibilityLabel="សម្អាត">
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>CLR</Text>
            </TouchableOpacity>
          </View>

          </>
          )}
          <View style={styles.keyRow}>
            <TouchableOpacity style={[
                styles.key, styles.spaceKey,
                { backgroundColor: theme.key, borderColor: theme.keyBorder },
              ]} onPress={() => handleKeyPress(' ')} accessibilityRole="button" accessibilityLabel="Space">
              <Text style={[styles.keyText, { color: theme.text }]}>Space</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.key,
                styles.micKey,
                { backgroundColor: isRecording ? "#991b1b" : theme.mod,
                  borderColor: isRecording ? "#f87171" : theme.modBorder },
                isRecording && styles.micKeyActive,
              ]}
              onPress={handleMicrophonePress}
              accessibilityRole="button"
              accessibilityLabel={isRecording ? 'បិទមីក្រូហ្វូន' : 'បើកមីក្រូហ្វូន'}
              accessibilityState={{ selected: isRecording }}
            >
              <Text style={[styles.keyTextSmall, { color: theme.text }]}>
                {isRecording ? '🎙️ ON' : '🎙️ MIC'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={[
                styles.key, styles.enterKey,
                { backgroundColor: theme.enter, borderColor: theme.accent },
              ]} onPress={() => dispatchWithFocus({ type: 'INSERT', text: '\n', now: Date.now() })} accessibilityRole="button" accessibilityLabel="បន្ទាត់ថ្មី">
              <Text style={[styles.keyText, { color: theme.text }]}>↵ Enter</Text>
            </TouchableOpacity>
          </View>
        </View>



      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
	
