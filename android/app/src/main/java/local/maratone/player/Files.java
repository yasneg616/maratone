package local.maratone.player;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONException;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;

/**
 * The files behind android/shell/files.js. Under /storage lie the folders that somebody
 * has chosen in the system's own dialog; they are only read, and nothing else on the
 * phone can be reached. Under /home the page keeps what it knows of them.
 */
final class Files {
    private static final String STORAGE = "com.android.externalstorage.documents";
    private static final String DOWNLOADS = "com.android.providers.downloads.documents";
    private static final String HOME = "/home/";
    private static final String[] COLUMNS = {
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_MIME_TYPE,
        DocumentsContract.Document.COLUMN_SIZE,
        DocumentsContract.Document.COLUMN_LAST_MODIFIED,
    };

    private final ContentResolver resolver;
    private final File home;

    Files(Context context) {
        resolver = context.getContentResolver();
        home = new File(context.getFilesDir(), "library");
    }

    /** Opens the system's dialog, in the folder for music if there is one. */
    static Intent ask() {
        return new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                .putExtra(DocumentsContract.EXTRA_INITIAL_URI,
                        DocumentsContract.buildDocumentUri(STORAGE, "primary:Music"))
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                        | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
    }

    /** Where a chosen folder lies, as people know it; null if it is not on the phone. */
    private static String place(Uri tree) {
        String document = DocumentsContract.getTreeDocumentId(tree);
        if (DOWNLOADS.equals(tree.getAuthority()))
            return document.startsWith("raw:/storage/") ? document.substring(4) : null;
        int cut = document.indexOf(':');
        if (!STORAGE.equals(tree.getAuthority()) || cut < 0) return null;
        String volume = document.substring(0, cut);
        String rest = document.substring(cut + 1);
        if (volume.equals("primary")) volume = "emulated/0";
        if (volume.equals("home")) volume = "emulated/0/Documents";
        return "/storage/" + volume + (rest.isEmpty() ? "" : "/" + rest);
    }

    /** Keeps the right to read a folder for the next starts as well. */
    String take(Uri tree) {
        String place = place(tree);
        if (place != null)
            resolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return place;
    }

    /** Gives back the right to all folders but these. */
    void keep(String json) throws JSONException {
        JSONArray list = new JSONArray(json);
        Set<String> kept = new HashSet<>();
        for (int i = 0; i < list.length(); i++) kept.add(list.getString(i));
        for (UriPermission given : resolver.getPersistedUriPermissions())
            if (!kept.contains(place(given.getUri())))
                resolver.releasePersistableUriPermission(
                        given.getUri(), Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }

    /** What the system calls it. Only what lies in a chosen folder has such a name. */
    private Uri find(String path) throws FileNotFoundException {
        for (UriPermission given : resolver.getPersistedUriPermissions()) {
            Uri tree = given.getUri();
            String place = place(tree);
            if (place == null || !(path + "/").startsWith(place + "/")) continue;
            String document = DocumentsContract.getTreeDocumentId(tree);
            String rest = path.substring(place.length());
            // a whole card ends with its colon, and no line follows that
            if (document.endsWith(":") && !rest.isEmpty()) rest = rest.substring(1);
            return DocumentsContract.buildDocumentUriUsingTree(tree, document + rest);
        }
        throw new FileNotFoundException(path);
    }

    private File own(String path) throws IOException {
        File file = new File(home, path.substring(HOME.length()));
        if (!file.getCanonicalPath().startsWith(home.getCanonicalPath() + File.separator))
            throw new FileNotFoundException(path);
        return file;
    }

    InputStream open(String path) throws IOException {
        if (path.startsWith(HOME)) return new FileInputStream(own(path));
        InputStream file = resolver.openInputStream(find(path));
        if (file == null) throw new FileNotFoundException(path);
        return file;
    }

    /** Only `length` bytes of it, from `from` on. */
    InputStream open(String path, long from, long length) throws IOException {
        InputStream file = open(path);
        try {
            for (long left = from; left > 0; ) {
                long step = file.skip(left);
                if (step <= 0) break;
                left -= step;
            }
        } catch (IOException e) {
            file.close();
            throw e;
        }
        return new FilterInputStream(file) {
            private long left = length;

            @Override
            public int read() throws IOException {
                int one = left > 0 ? super.read() : -1;
                if (one >= 0) left--;
                return one;
            }

            @Override
            public int read(byte[] into, int at, int most) throws IOException {
                if (left <= 0) return -1;
                int got = super.read(into, at, (int) Math.min(most, left));
                if (got > 0) left -= got;
                return got;
            }

            @Override
            public int available() throws IOException {
                return (int) Math.min(super.available(), left);
            }
        };
    }

    /** [name, whether it is a folder, size, time of the last change] for all that is in it. */
    String list(String path) throws IOException {
        JSONArray rows = new JSONArray();
        if (path.startsWith(HOME)) {
            File[] files = own(path).listFiles();
            if (files == null) throw new FileNotFoundException(path);
            for (File file : files)
                rows.put(new JSONArray().put(file.getName()).put(file.isDirectory())
                        .put(file.length()).put(file.lastModified()));
            return rows.toString();
        }
        Uri folder = find(path);
        Uri inside = DocumentsContract.buildChildDocumentsUriUsingTree(
                folder, DocumentsContract.getDocumentId(folder));
        try (Cursor all = resolver.query(inside, COLUMNS, null, null, null)) {
            if (all == null) throw new FileNotFoundException(path);
            while (all.moveToNext())
                rows.put(new JSONArray().put(all.getString(0))
                        .put(DocumentsContract.Document.MIME_TYPE_DIR.equals(all.getString(1)))
                        .put(all.getLong(2)).put(all.getLong(3)));
        }
        return rows.toString();
    }

    void write(String path, String data, boolean coded) throws IOException {
        File file = own(path);
        File folder = file.getParentFile();
        if (folder != null && !folder.isDirectory() && !folder.mkdirs())
            throw new IOException(path);
        try (OutputStream out = new FileOutputStream(file)) {
            out.write(coded ? Base64.decode(data, Base64.DEFAULT)
                    : data.getBytes(StandardCharsets.UTF_8));
        }
    }

    boolean has(String path) throws IOException {
        return own(path).exists();
    }

    void rename(String from, String to) throws IOException {
        if (!own(from).renameTo(own(to))) throw new IOException(from);
    }

    void remove(String path) throws IOException {
        File file = own(path);
        if (file.exists() && !file.delete()) throw new IOException(path);
    }
}
