package cl.swipezen.app;

import android.app.AlertDialog;
import android.os.Bundle;
import android.webkit.JsResult;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // Without a WebView in the phone, Capacitor shows its own notice and there is no bridge.
        if (bridge != null) bridge.getWebView().setWebChromeClient(new SpanishDialogs(bridge));
    }

    // The one of Capacitor always says OK and Cancel, in any language.
    private static class SpanishDialogs extends BridgeWebChromeClient {

        private final Bridge bridge;

        SpanishDialogs(Bridge bridge) {
            super(bridge);
            this.bridge = bridge;
        }

        @Override
        public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            if (bridge.getActivity().isFinishing()) {
                result.cancel();
                return true;
            }
            new AlertDialog.Builder(view.getContext())
                .setMessage(message)
                .setPositiveButton(R.string.dialog_accept, (dialog, button) -> result.confirm())
                .setNegativeButton(R.string.dialog_cancel, (dialog, button) -> result.cancel())
                .setOnCancelListener((dialog) -> result.cancel())
                .show();
            return true;
        }
    }
}
