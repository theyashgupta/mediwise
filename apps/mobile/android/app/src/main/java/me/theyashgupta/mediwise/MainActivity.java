package me.theyashgupta.mediwise;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import java.util.ArrayList;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        if (savedInstanceState != null ||
            (getIntent().getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) {
            setIntent(new Intent(this, MainActivity.class));
        }
        filterStreams(getIntent());
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        filterStreams(intent);
        super.onNewIntent(intent);
    }

    @SuppressWarnings("deprecation")
    private void filterStreams(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_SEND.equals(action)) {
            Object stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (!(stream instanceof Uri uri) || !isExternalContent(uri)) {
                intent.removeExtra(Intent.EXTRA_STREAM);
            }
        } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
            ArrayList<?> streams = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            intent.removeExtra(Intent.EXTRA_STREAM);
            if (streams == null) return;
            ArrayList<Uri> allowed = new ArrayList<>();
            for (Object stream : streams) {
                if (stream instanceof Uri uri && isExternalContent(uri)) allowed.add(uri);
            }
            if (!allowed.isEmpty()) intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, allowed);
        }
    }

    private boolean isExternalContent(Uri uri) {
        return "content".equals(uri.getScheme()) && uri.getHost() != null &&
            !(getPackageName() + ".fileprovider").equalsIgnoreCase(uri.getHost());
    }
}
