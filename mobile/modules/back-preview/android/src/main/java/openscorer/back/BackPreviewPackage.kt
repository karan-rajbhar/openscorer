package openscorer.back

import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.annotation.RequiresApi
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import expo.modules.core.BasePackage
import expo.modules.core.interfaces.ReactActivityLifecycleListener
import java.lang.ref.WeakReference

class BackPreviewPackage : BasePackage() {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> =
    if (Build.VERSION.SDK_INT >= BackGate.SINCE) listOf(PutGate) else emptyList()
}

@RequiresApi(Build.VERSION_CODES.TIRAMISU)
private object PutGate : ReactActivityLifecycleListener {
  /**
   * AndroidX puts the phone's own dispatcher in place on `ON_CREATE`, and the
   * first that waits registers there on `ON_START`. In between is our turn:
   * who is added later hears an event later.
   */
  override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
    val back = (activity as? ComponentActivity)?.onBackPressedDispatcher ?: return
    val gate = BackGate(activity.onBackInvokedDispatcher)
    BackGate.open = WeakReference(gate)
    activity.lifecycle.addObserver(LifecycleEventObserver { _, event ->
      if (event == Lifecycle.Event.ON_CREATE) back.setOnBackInvokedDispatcher(gate)
    })
  }
}
