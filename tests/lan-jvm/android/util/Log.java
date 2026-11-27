package android.util;

public final class Log {
    private Log() {}

    public static int i(String tag, String message) {
        System.out.println("I/" + tag + ": " + message);
        return 0;
    }

    public static int w(String tag, String message) {
        System.out.println("W/" + tag + ": " + message);
        return 0;
    }

    public static int w(String tag, String message, Throwable error) {
        System.out.println("W/" + tag + ": " + message + " " + error);
        return 0;
    }
}
