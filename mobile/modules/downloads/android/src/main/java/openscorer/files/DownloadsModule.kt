package openscorer.files

import android.content.ActivityNotFoundException
import android.content.ContentValues
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException

/** The phone's own Downloads folder. From Android 10 on an app may put files there without asking for anything. */
class DownloadsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Downloads")

    // Not on the main thread: Expo has one of its own for these.
    AsyncFunction("save") { file: String, name: String, type: String ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw IOException("No Downloads for an app before Android 10")
      val phone = (appContext.reactContext ?: throw Exceptions.ReactContextLost()).contentResolver
      val about = ContentValues().apply {
        put(MediaStore.MediaColumns.DISPLAY_NAME, name)
        put(MediaStore.MediaColumns.MIME_TYPE, type)
        // Nobody sees it before all of it is there.
        put(MediaStore.MediaColumns.IS_PENDING, 1)
      }
      // A second one of this name gets "(1)" from the phone.
      val downloads = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
      val place = phone.insert(downloads, about) ?: throw IOException("Downloads took no new file")
      try {
        val from = phone.openInputStream(Uri.parse(file)) ?: throw IOException("The file cannot be read")
        from.use {
          val to = phone.openOutputStream(place) ?: throw IOException("Downloads cannot be written to")
          to.use { from.copyTo(to) }
        }
        phone.update(place, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
      } catch (e: Exception) {
        phone.delete(place, null, null)
        throw e
      }
      place.toString()
    }

    AsyncFunction("open") { address: String, type: String ->
      val view = Intent(Intent.ACTION_VIEW)
        .setDataAndType(Uri.parse(address), type)
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      try {
        appContext.throwingActivity.startActivity(view)
        true
      } catch (e: ActivityNotFoundException) {
        false
      }
    }.runOnQueue(Queues.MAIN)
  }
}
