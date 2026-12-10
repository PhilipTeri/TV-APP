package com.pbtv.player;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.text.InputType;
import android.app.AlertDialog;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * PBTV for Android TV / Fire TV.
 * The screens are the same web pages as the browser version, shown full screen in a WebView.
 * Videos are handed to the device's own player (PlayerActivity), which plays MKV, HEVC and Dolby audio.
 */
public class MainActivity extends Activity {
    private static final int PLAY_REQUEST = 1;
    private WebView web;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION);

        WebView.setWebContentsDebuggingEnabled(true);
        createWebView();
    }

    private void createWebView() {
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#07070b"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // login, My List, settings
        s.setDatabaseEnabled(true);            // library cache
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);           // follow the page's viewport setting
        s.setLoadWithOverviewMode(true);
        s.setTextZoom(100);                   // ignore the TV's text-size setting (PBTV sizes itself)
        s.setSupportZoom(false);
        s.setAllowFileAccess(true);
        // the page is a local file; let it talk to your provider directly (no browser blocking)
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setUserAgentString(s.getUserAgentString() + " PBTV-Android");
        // PBTV's own messages ("[PBTV] library sorted in ...") and errors go to the Fire TV log,
        // which "Collect PBTV log.bat" can save to the desktop
        web.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
                String msg = m.message();
                if (m.messageLevel() == android.webkit.ConsoleMessage.MessageLevel.ERROR)
                    android.util.Log.e("PBTV", msg + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
                else if (msg != null && msg.startsWith("[PBTV]")) android.util.Log.w("PBTV", msg);
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            // the screen part crashed or Android closed it to free memory (common while a video plays):
            // build a fresh one and reload PBTV instead of leaving a black screen
            @Override
            public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) {
                runOnUiThread(MainActivity.this::rebuildWebView);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                // make sure PBTV fits itself to the TV once the page is ready
                view.evaluateJavascript("window.dispatchEvent(new Event('resize'))", null);
            }
        });
        web.addJavascriptInterface(new Bridge(), "PBTVNative");
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        setContentView(web);
        web.requestFocus();
        web.loadUrl("file:///android_asset/www/index.html");
    }

    private void rebuildWebView() {
        try {
            if (web != null) {
                android.view.ViewGroup parent = (android.view.ViewGroup) web.getParent();
                if (parent != null) parent.removeView(web);
                web.destroy();
            }
        } catch (Exception ignored) { }
        web = null;
        createWebView();
    }

    /** Things the PBTV page can ask the app to do. */
    private class Bridge {
        @JavascriptInterface
        public void play(final String url, final String title, final double startMs, final boolean live) {
            runOnUiThread(() -> {
                Intent i = new Intent(MainActivity.this, PlayerActivity.class);
                i.putExtra("url", url);
                i.putExtra("title", title);
                i.putExtra("start", (long) startMs);
                i.putExtra("live", live);
                startActivityForResult(i, PLAY_REQUEST);
            });
        }

        // the TV's real size in web pixels, so PBTV can fit the screen exactly
        @JavascriptInterface
        public double screenWidth() {
            float d = getResources().getDisplayMetrics().density;
            return web.getWidth() > 0 ? web.getWidth() / d : getResources().getDisplayMetrics().widthPixels / d;
        }

        @JavascriptInterface
        public double screenHeight() {
            float d = getResources().getDisplayMetrics().density;
            return web.getHeight() > 0 ? web.getHeight() / d : getResources().getDisplayMetrics().heightPixels / d;
        }

        // a text box was selected: ask for the text in a native Android typing box.
        // Its keyboard opens and closes reliably, and phone typing (Fire TV app / QR code) works with it.
        @JavascriptInterface
        public void editText(final String id, final String label, final String value, final boolean password) {
            runOnUiThread(() -> showTextDialog(id, label, value, password));
        }

        // (older way, kept for reference) bring up the on-screen keyboard over the web page
        @JavascriptInterface
        public void showKeyboard() {
            runOnUiThread(() -> {
                web.requestFocus();
                // a normal (not forced) keyboard: Android closes it by itself when you leave PBTV.
                // Short delay so the web page has finished selecting the text box first.
                web.postDelayed(() -> {
                    InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null) imm.showSoftInput(web, 0);
                }, 150);
            });
        }

        // the text box was left: put the keyboard away
        @JavascriptInterface
        public void hideKeyboard() {
            runOnUiThread(MainActivity.this::closeKeyboard);
        }

        // e.g. "1.0.15", shown in PBTV's Settings
        @JavascriptInterface
        public String appVersion() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
            catch (Exception e) { return "?"; }
        }

        @JavascriptInterface
        public void exit() {
            runOnUiThread(MainActivity.this::finish);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PLAY_REQUEST) return;
        long pos = 0, dur = 0;
        boolean ended = false;
        String action = "";
        if (data != null) {
            pos = data.getLongExtra("pos", 0);
            dur = data.getLongExtra("dur", 0);
            ended = data.getBooleanExtra("ended", false);
            String a = data.getStringExtra("action");
            if (a != null) action = a;
        }
        String js = "window.pbtvNativeDone && window.pbtvNativeDone(" + pos + "," + dur + "," + ended + "," + jsString(action) + ")";
        web.evaluateJavascript(js, null);
    }

    // ---- remote control: turn Fire TV / Android TV remote buttons into the keys PBTV understands ----
    private boolean okHeld = false, okLong = false;

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int code = webKeyFor(e.getKeyCode());
        if (code == 0) return super.dispatchKeyEvent(e);
        if (code == 13 && System.currentTimeMillis() < ignoreOkUntil) return true;
        if (code == 13) {
            // OK is sent when it's let go, so holding it can mean something else:
            // hold OK on a title = the little My List / Hide pop-up (same as the Menu button)
            if (e.getAction() == KeyEvent.ACTION_DOWN) {
                if (e.getRepeatCount() == 0) { okHeld = true; okLong = false; }
                else if (okHeld && !okLong && e.getEventTime() - e.getDownTime() >= 550) {
                    okLong = true;
                    sendKey("keydown", 1082, false);
                    sendKey("keyup", 1082, false);
                }
            } else if (e.getAction() == KeyEvent.ACTION_UP) {
                if (okHeld && !okLong) { sendKey("keydown", 13, false); sendKey("keyup", 13, false); }
                okHeld = false; okLong = false;
            }
            return true;
        }
        if (e.getAction() == KeyEvent.ACTION_DOWN) sendKey("keydown", code, e.getRepeatCount() > 0);
        else if (e.getAction() == KeyEvent.ACTION_UP) sendKey("keyup", code, false);
        return true;
    }

    private static int webKeyFor(int k) {
        switch (k) {
            case KeyEvent.KEYCODE_DPAD_LEFT: return 37;
            case KeyEvent.KEYCODE_DPAD_UP: return 38;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return 39;
            case KeyEvent.KEYCODE_DPAD_DOWN: return 40;
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER: return 13;
            case KeyEvent.KEYCODE_BACK: return 461;            // Back
            case KeyEvent.KEYCODE_MENU: return 1082;           // Menu (three lines) = pop-up with My List / Hide
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: return 179;
            case KeyEvent.KEYCODE_MEDIA_REWIND: return 33;     // jump up through long lists
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: return 34; // jump down through long lists
            case KeyEvent.KEYCODE_CHANNEL_UP:
            case KeyEvent.KEYCODE_PAGE_UP: return 33;
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
            case KeyEvent.KEYCODE_PAGE_DOWN: return 34;
            default: return 0;
        }
    }

    private void sendKey(String type, int code, boolean repeat) {
        String js = "(function(){var e=new KeyboardEvent('" + type + "',{bubbles:true,cancelable:true,repeat:" + repeat + "});"
                + "Object.defineProperty(e,'keyCode',{get:function(){return " + code + "}});"
                + "Object.defineProperty(e,'which',{get:function(){return " + code + "}});"
                + "(document.activeElement||document.body||document).dispatchEvent(e);})()";
        web.evaluateJavascript(js, null);
    }

    private static String jsString(String s) {
        StringBuilder b = new StringBuilder("'");
        for (char c : s.toCharArray()) {
            if (c == '\\' || c == '\'') b.append('\\').append(c);
            else if (c < 32) b.append(' ');
            else b.append(c);
        }
        return b.append('\'').toString();
    }

    private void showTextDialog(final String id, String label, String value, boolean password) {
        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setText(value == null ? "" : value);
        input.setSelection(input.getText().length());
        input.setInputType(password
                ? (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD)  // shown while typing, hidden in PBTV
                : (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI));
        input.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        final AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(label == null || label.isEmpty() ? "Type" : label)
                .setView(input)
                .setPositiveButton("OK", (d, w) -> sendText(id, input.getText().toString(), true))
                .setNegativeButton("Cancel", (d, w) -> sendText(id, null, false))
                .setOnCancelListener(d -> sendText(id, null, false))
                .create();
        input.setOnEditorActionListener((v, actionId, ev) -> {
            if (actionId == EditorInfo.IME_ACTION_DONE || actionId == EditorInfo.IME_ACTION_NEXT
                    || (ev != null && ev.getKeyCode() == KeyEvent.KEYCODE_ENTER)) {
                sendText(id, input.getText().toString(), true);
                dialog.dismiss();
                return true;
            }
            return false;
        });
        if (dialog.getWindow() != null) dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        dialog.show();
        input.requestFocus();
    }

    // the keyboard's Next/Done press can arrive again as an OK press after the box closes:
    // ignore OK for a moment so it doesn't open the next box by itself
    private long ignoreOkUntil = 0;

    private void sendText(String id, String text, boolean ok) {
        ignoreOkUntil = System.currentTimeMillis() + 700;
        String js = "window.pbtvTextDone && window.pbtvTextDone(" + jsString(id) + "," + (ok ? jsString(text) : "null") + ")";
        web.evaluateJavascript(js, null);
    }

    private void closeKeyboard() {
        InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        if (imm != null && web != null) imm.hideSoftInputFromWindow(web.getWindowToken(), 0);
    }

    // Home button pressed: close the keyboard while PBTV still owns the screen
    @Override
    protected void onUserLeaveHint() {
        closeKeyboard();
        super.onUserLeaveHint();
    }

    @Override
    protected void onPause() {
        closeKeyboard();   // never leave the keyboard on screen when PBTV is in the background
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }
}
