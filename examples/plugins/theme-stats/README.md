# Theme Stats 1.1.0

A read-only Blogger Local Studio SDK v1 extension. Its semantic `chart` icon is drawn by Studio; no custom image or icon URL is required.

The dashboard shows the UTF-8 byte size of the active local template and its defined Blogger sections and widgets, including hidden or conditional elements. Valid XML is counted using the Blogger XML namespace. Hybrid/non-strict XML uses an explicitly marked estimate based on source tags, excluding comments, CDATA, raw scripts, and style contents.

## Try it

1. Import the supplied `studio-theme-stats.zip` in Developer Tools → Plugins, or add it to Plugin Library and choose Install.
2. Review and enable the requested `theme.read` permission.
3. Launch the extension. It follows Studio's Arabic/English, light/dark appearance.
4. Close and reopen after changing the template to obtain a new snapshot.

The extension does not modify the template, read account details, publish, fetch the network, or subscribe to live updates. An installed 1.0.0 remains unchanged; keep its archive if desired, then explicitly remove the installed copy and install 1.1.0 to upgrade.

## العربية

إضافة للقراءة فقط تعرض حجم XML بالبايت وعدد الأقسام والأدوات المعرّفة في القالب المحلي. إذا كان XML غير صارم، يظهر تنبيه بأن العدّ تقديري. استورد ZIP، راجع صلاحية قراءة القالب وفعّل الإضافة ثم شغّلها. أغلقها وأعد تشغيلها لتحديث اللقطة بعد تغيير القالب. لا تعدّل ملفاتك، ولا تتصل بالشبكة أو بحساب Blogger، ولا تملك صلاحية النشر.
