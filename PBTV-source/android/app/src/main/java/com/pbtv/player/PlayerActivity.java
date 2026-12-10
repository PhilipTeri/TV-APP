package com.pbtv.player;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.widget.Toast;

import androidx.annotation.OptIn;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;

/**
 * Full-screen video using the device's own player (Media3 / ExoPlayer).
 * Remote: OK or Play/Pause = pause, Left/Right = back 10s / forward 30s, Rewind/Fast-forward too.
 * Live TV: Up/Down (or Channel +/-) = next / previous channel. Back = leave.
 * When it closes it tells PBTV where you got to so progress is saved.
 */
@OptIn(markerClass = UnstableApi.class)
public class PlayerActivity extends Activity {
    private ExoPlayer player;
    private PlayerView view;
    private boolean live;
    private boolean done;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);

        Intent in = getIntent();
        String url = in.getStringExtra("url");
        String title = in.getStringExtra("title");
        long start = in.getLongExtra("start", 0);
        live = in.getBooleanExtra("live", false);
        if (url == null) { finishWith(false, "error:No address for this video"); return; }

        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
                .setUserAgent("Mozilla/5.0 (Linux; Android) PBTV")
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(15000)
                .setReadTimeoutMs(20000);
        DefaultRenderersFactory renderers = new DefaultRenderersFactory(this).setEnableDecoderFallback(true);
        player = new ExoPlayer.Builder(this, renderers)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(http))
                .setSeekBackIncrementMs(10000)
                .setSeekForwardIncrementMs(30000)
                .build();

        view = new PlayerView(this);
        view.setPlayer(player);
        view.setKeepScreenOn(true);
        view.setControllerShowTimeoutMs(3500);
        view.setShowNextButton(false);
        view.setShowPreviousButton(false);
        if (live) {
            view.setShowFastForwardButton(false);
            view.setShowRewindButton(false);
        }
        setContentView(view);

        MediaItem.Builder item = new MediaItem.Builder().setUri(Uri.parse(url));
        if (url.contains(".m3u8")) item.setMimeType(MimeTypes.APPLICATION_M3U8);
        if (start > 0) player.setMediaItem(item.build(), start);
        else player.setMediaItem(item.build());

        player.addListener(new Player.Listener() {
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED && !live) finishWith(true, "");
            }

            @Override
            public void onPlayerError(PlaybackException e) {
                if (live && e.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
                    player.seekToDefaultPosition();
                    player.prepare();
                    return;
                }
                String msg = e.getErrorCodeName();
                Throwable cause = e.getCause();
                if (cause != null && cause.getMessage() != null) msg += " - " + cause.getMessage();
                finishWith(false, "error:" + msg);
            }
        });
        player.setPlayWhenReady(true);
        player.prepare();
        if (title != null && !title.isEmpty()) Toast.makeText(this, title, Toast.LENGTH_SHORT).show();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        boolean down = e.getAction() == KeyEvent.ACTION_DOWN;
        if (k == KeyEvent.KEYCODE_BACK) {
            if (e.getAction() == KeyEvent.ACTION_UP) finishWith(false, "");
            return true;
        }
        if (player == null) return super.dispatchKeyEvent(e);
        if (live) {
            if (k == KeyEvent.KEYCODE_DPAD_UP || k == KeyEvent.KEYCODE_CHANNEL_UP || k == KeyEvent.KEYCODE_PAGE_UP) {
                if (down && e.getRepeatCount() == 0) finishWith(false, "next");
                return true;
            }
            if (k == KeyEvent.KEYCODE_DPAD_DOWN || k == KeyEvent.KEYCODE_CHANNEL_DOWN || k == KeyEvent.KEYCODE_PAGE_DOWN) {
                if (down && e.getRepeatCount() == 0) finishWith(false, "prev");
                return true;
            }
        }
        switch (k) {
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                if (down && e.getRepeatCount() == 0) { player.setPlayWhenReady(!player.getPlayWhenReady()); view.showController(); }
                return true;
            case KeyEvent.KEYCODE_DPAD_LEFT:
            case KeyEvent.KEYCODE_MEDIA_REWIND:
                if (live) return super.dispatchKeyEvent(e);
                if (down) { player.seekBack(); view.showController(); }
                return true;
            case KeyEvent.KEYCODE_DPAD_RIGHT:
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                if (live) return super.dispatchKeyEvent(e);
                if (down) { player.seekForward(); view.showController(); }
                return true;
            default:
                return super.dispatchKeyEvent(e);
        }
    }

    private void finishWith(boolean ended, String action) {
        if (done) return;
        done = true;
        long pos = 0, dur = 0;
        if (player != null) {
            pos = Math.max(0, player.getCurrentPosition());
            long d = player.getDuration();
            dur = d == C.TIME_UNSET ? 0 : Math.max(0, d);
        }
        Intent r = new Intent();
        r.putExtra("pos", pos);
        r.putExtra("dur", dur);
        r.putExtra("ended", ended);
        r.putExtra("action", action);
        setResult(RESULT_OK, r);
        finish();
    }

    @Override
    protected void onStop() {
        super.onStop();
        // pressed Home or switched app: stop the stream (frees your one provider connection)
        if (!done) finishWith(false, "");
    }

    @Override
    protected void onDestroy() {
        if (player != null) { player.release(); player = null; }
        super.onDestroy();
    }
}
