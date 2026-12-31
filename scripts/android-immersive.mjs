import fs from 'node:fs';
import path from 'node:path';

// 1. Горизонтальная ориентация и разрешение ws:// LAN-подключений в AndroidManifest.xml
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
let xml = fs.readFileSync(manifestPath, 'utf8');
if (!xml.includes('screenOrientation')) {
  xml = xml.replace('<activity', '<activity\n            android:screenOrientation="sensorLandscape"');
}
if (!xml.includes('usesCleartextTraffic')) {
  xml = xml.replace('<application', '<application\n        android:usesCleartextTraffic="true"');
}
fs.writeFileSync(manifestPath, xml, 'utf8');

// 2. Тёмные полноэкранные темы (v1, night, v28, v29, v30) без белых/серых полос и отступов у вырезов
const baseStylesXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.NoActionBar">
        <item name="colorPrimary">@color/colorPrimary</item>
        <item name="colorPrimaryDark">@color/colorPrimaryDark</item>
        <item name="colorAccent">@color/colorAccent</item>
        <item name="android:windowBackground">#0d1117</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowContentOverlay">@null</item>
        <item name="android:windowDrawsSystemBarBackgrounds">true</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowBackground">#0d1117</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowContentOverlay">@null</item>
        <item name="android:windowDrawsSystemBarBackgrounds">true</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="windowSplashScreenBackground">#0d1117</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
    </style>
</resources>
`;
fs.writeFileSync('android/app/src/main/res/values/styles.xml', baseStylesXml, 'utf8');
fs.mkdirSync('android/app/src/main/res/values-night', { recursive: true });
fs.writeFileSync('android/app/src/main/res/values-night/styles.xml', baseStylesXml, 'utf8');

function buildApiStyles({ cutoutMode, contrast }) {
  const contrastItems = contrast
    ? `
        <item name="android:enforceStatusBarContrast">false</item>
        <item name="android:enforceNavigationBarContrast">false</item>`
    : '';
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.NoActionBar">
        <item name="colorPrimary">@color/colorPrimary</item>
        <item name="colorPrimaryDark">@color/colorPrimaryDark</item>
        <item name="colorAccent">@color/colorAccent</item>
        <item name="android:windowBackground">#0d1117</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowContentOverlay">@null</item>
        <item name="android:windowDrawsSystemBarBackgrounds">true</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>${contrastItems}
        <item name="android:windowLayoutInDisplayCutoutMode">${cutoutMode}</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowBackground">#0d1117</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowContentOverlay">@null</item>
        <item name="android:windowDrawsSystemBarBackgrounds">true</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>${contrastItems}
        <item name="android:windowLayoutInDisplayCutoutMode">${cutoutMode}</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="windowSplashScreenBackground">#0d1117</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>${contrastItems}
        <item name="android:windowLayoutInDisplayCutoutMode">${cutoutMode}</item>
    </style>
</resources>
`;
}

fs.mkdirSync('android/app/src/main/res/values-v28', { recursive: true });
fs.writeFileSync(
  'android/app/src/main/res/values-v28/styles.xml',
  buildApiStyles({ cutoutMode: 'shortEdges', contrast: false }),
  'utf8'
);

fs.mkdirSync('android/app/src/main/res/values-v29', { recursive: true });
fs.writeFileSync(
  'android/app/src/main/res/values-v29/styles.xml',
  buildApiStyles({ cutoutMode: 'shortEdges', contrast: true }),
  'utf8'
);

fs.mkdirSync('android/app/src/main/res/values-v30', { recursive: true });
fs.writeFileSync(
  'android/app/src/main/res/values-v30/styles.xml',
  buildApiStyles({ cutoutMode: 'always', contrast: true }),
  'utf8'
);

// 3. Полное удаление inset-отступов и иммерсивный полноэкранный режим в MainActivity.java
function findMainActivity(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (ent.name === 'MainActivity.java') {
      return full;
    }
  }
  return null;
}

const mainActPath = findMainActivity('android/app/src/main/java');
if (!mainActPath) throw new Error('MainActivity.java not found');
const curJava = fs.readFileSync(mainActPath, 'utf8');
const pkgMatch = curJava.match(/package\s+([^;]+);/);
const pkgName = pkgMatch ? pkgMatch[1] : 'com.strikepoint.fps';

const immersiveJava = `package ${pkgName};

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyImmersiveMode();
        installZeroMarginInsetsListener();
        View decor = getWindow().getDecorView();
        decor.post(() -> {
            applyImmersiveMode();
            clearWebViewMargins();
        });
        decor.setOnSystemUiVisibilityChangeListener(visibility -> applyImmersiveMode());
    }

    @Override
    public void onResume() {
        super.onResume();
        applyImmersiveMode();
        clearWebViewMargins();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveMode();
            clearWebViewMargins();
        }
    }

    private void installZeroMarginInsetsListener() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        View webView = getBridge().getWebView();
        ViewCompat.setOnApplyWindowInsetsListener(webView, (v, insets) -> {
            if (!insets.isVisible(WindowInsetsCompat.Type.ime())) {
                clearViewMargins(v);
            }
            return WindowInsetsCompat.CONSUMED;
        });
    }

    private void clearWebViewMargins() {
        if (getBridge() == null || getBridge().getWebView() == null) return;
        clearViewMargins(getBridge().getWebView());
    }

    private void clearViewMargins(View v) {
        ViewGroup.LayoutParams lp = v.getLayoutParams();
        if (lp instanceof ViewGroup.MarginLayoutParams) {
            ViewGroup.MarginLayoutParams mlp = (ViewGroup.MarginLayoutParams) lp;
            if (mlp.leftMargin != 0 || mlp.topMargin != 0 || mlp.rightMargin != 0 || mlp.bottomMargin != 0) {
                mlp.setMargins(0, 0, 0, 0);
                v.setLayoutParams(mlp);
            }
        }
    }

    @SuppressWarnings("deprecation")
    private void applyImmersiveMode() {
        Window window = getWindow();
        int bgColor = Color.parseColor("#0d1117");
        window.clearFlags(WindowManager.LayoutParams.FLAG_FORCE_NOT_FULLSCREEN);
        window.addFlags(
            WindowManager.LayoutParams.FLAG_FULLSCREEN
                | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
        );
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
            window.setAttributes(lp);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }
        View decor = window.getDecorView();
        decor.setBackgroundColor(bgColor);
        decor.setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(bgColor);
        }
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, decor);
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }
}
`;
fs.writeFileSync(mainActPath, immersiveJava, 'utf8');
console.log('Patched immersive fullscreen in', mainActPath);
