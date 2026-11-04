const fs = require('fs');
const path = 'src/components/keyboard/KeiMasterApp.tsx';
let src = fs.readFileSync(path, 'utf8');
const results = [];

// 1) imports
const importAnchor = "import { SIGIL_CATEGORIES } from '../../utils/sigils';";
if (src.includes("import LanguageSelector from '../LanguageSelector';")) {
  results.push('… imports already present, skipped');
} else if (src.includes(importAnchor)) {
  src = src.replace(
    importAnchor,
    importAnchor +
      "\nimport LanguageSelector from '../LanguageSelector';" +
      "\nimport { KEI_LANGUAGES } from '../../utils/languages';"
  );
  results.push('✓ imports added');
} else {
  results.push('✗ IMPORT ANCHOR NOT FOUND — imports NOT added');
}

// 2) handler
const handlerAnchor = 'const handleCopy = async () => {';
if (src.includes('handleLanguageChange')) {
  results.push('… handler already present, skipped');
} else if (src.includes(handlerAnchor)) {
  const handlerCode =
    "const handleLanguageChange = useCallback((id) => {\n" +
    "    const lang = KEI_LANGUAGES.find((l) => l.id === id);\n" +
    "    if (!lang) return;\n" +
    "    setKeyboardLayout(lang.code === 'km' ? 'khmer' : 'english');\n" +
    "  }, []);\n\n  ";
  src = src.replace(handlerAnchor, handlerCode + handlerAnchor);
  results.push('✓ handleLanguageChange added');
} else {
  results.push('✗ HANDLER ANCHOR NOT FOUND — handler NOT added');
}

// 3) JSX
const jsxMarker = 'accessibilityLabel="សម្អាតការស្វែងរក"';
if (src.includes('<LanguageSelector')) {
  results.push('… <LanguageSelector /> already present, skipped');
} else {
  const markerIdx = src.indexOf(jsxMarker);
  const closeIdx = markerIdx === -1 ? -1 : src.indexOf('</View>', markerIdx);
  if (markerIdx === -1) {
    results.push('✗ JSX MARKER NOT FOUND — <LanguageSelector/> NOT inserted');
  } else if (closeIdx === -1) {
    results.push('✗ Closing </View> NOT FOUND — <LanguageSelector/> NOT inserted');
  } else {
    const insertion = '          <LanguageSelector onChange={handleLanguageChange} />\n        ';
    src = src.slice(0, closeIdx) + insertion + src.slice(closeIdx);
    results.push('✓ <LanguageSelector /> inserted into search bar');
  }
}

fs.writeFileSync(path, src, 'utf8');
console.log(results.join('\n'));
console.log('Done — file saved with whatever succeeded above.');
