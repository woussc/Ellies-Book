import type { CapacitorConfig } from '@capacitor/cli';
import { KeyboardResize } from '@capacitor/keyboard';

const config: CapacitorConfig = {
  appId: 'com.woussc.elliesbook',
  appName: "TabCheck",
  webDir: 'dist-ios',
  backgroundColor: '#f2f2f7',
  ios: { backgroundColor: '#f2f2f7', preferredContentMode: 'mobile' },
  plugins: {
    Keyboard: { resize: KeyboardResize.Native },
    StatusBar: { style: 'DEFAULT', backgroundColor: '#f2f2f7' },
  },
};

export default config;
