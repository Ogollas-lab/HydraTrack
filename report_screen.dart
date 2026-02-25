import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';
import 'dart:io';
import 'package:provider/provider.dart';
import 'package:intl/intl.dart';
import 'package:flutter/services.dart';
import 'package:path_provider/path_provider.dart';
import 'dart:convert';
import 'package:http/http.dart' as http;

import '../providers/auth_provider.dart';
import '../providers/project_provider.dart';
import '../providers/report_provider.dart';
import '../models/project.dart';
import '../models/report.dart';
import '../services/location_service.dart';
import '../services/offline_storage.dart';
import '../utils/constants.dart';
import '../widgets/gps_indicator.dart';
import '../widgets/photo_grid.dart';
import '../widgets/custom_slider.dart';

class ReportScreen extends StatefulWidget {
  final Project project;
  
  const ReportScreen({
    super.key,
    required this.project,
  });

  @override
  State<ReportScreen> createState() => _ReportScreenState();
}

class _ReportScreenState extends State<ReportScreen> with SingleTickerProviderStateMixin {
  // Form controllers
  final TextEditingController _commentsController = TextEditingController();
  final TextEditingController _workDoneController = TextEditingController();
  final TextEditingController _workPlannedController = TextEditingController();
  final TextEditingController _issuesController = TextEditingController();
  final TextEditingController _materialsController = TextEditingController();
  final TextEditingController _equipmentController = TextEditingController();
  
  // State variables
  double _progress = 0;
  List<File> _photos = [];
  Position? _currentPosition;
  bool _isLoading = false;
  bool _isOnline = true;
  String? _geofenceStatus;
  double _distanceToSite = 0;
  bool _isWithinGeofence = false;
  int _labourCount = 0;
  String _weatherCondition = 'Sunny';
  
  // Animation
  late AnimationController _animationController;
  late Animation<double> _fadeAnimation;
  
  // Weather options
  final List<String> _weatherOptions = ['Sunny', 'Cloudy', 'Rainy', 'Windy', 'Dusty', 'Hot'];
  
  @override
  void initState() {
    super.initState();
    _initializeReport();
    _checkConnectivity();
    _setupAnimation();
  }
  
  @override
  void dispose() {
    _commentsController.dispose();
    _workDoneController.dispose();
    _workPlannedController.dispose();
    _issuesController.dispose();
    _materialsController.dispose();
    _equipmentController.dispose();
    _animationController.dispose();
    super.dispose();
  }
  
  void _setupAnimation() {
    _animationController = AnimationController(
      vsync: this,
      duration: const Duration(milliseconds: 800),
    );
    _fadeAnimation = Tween<double>(begin: 0.0, end: 1.0).animate(
      CurvedAnimation(parent: _animationController, curve: Curves.easeIn),
    );
    _animationController.forward();
  }
  
  Future<void> _initializeReport() async {
    await _checkLocationPermission();
    await _getCurrentLocation();
  }
  
  Future<void> _checkConnectivity() async {
    // Check internet connectivity
    // Implementation omitted for brevity
  }
  
  Future<void> _checkLocationPermission() async {
    LocationPermission permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }
    if (permission == LocationPermission.deniedForever) {
      _showLocationSettingsDialog();
    }
  }
  
  Future<void> _getCurrentLocation() async {
    try {
      setState(() => _isLoading = true);
      
      Position position = await Geolocator.getCurrentPosition(
        desiredAccuracy: LocationAccuracy.high,
        timeLimit: const Duration(seconds: 10),
      );
      
      setState(() {
        _currentPosition = position;
        _isLoading = false;
      });
      
      await _verifyGeofence(position);
      
    } catch (e) {
      setState(() => _isLoading = false);
      _showErrorSnackBar('Failed to get GPS location. Please try again.');
    }
  }
  
  Future<void> _verifyGeofence(Position position) async {
    try {
      setState(() {
        _geofenceStatus = 'Verifying location...';
      });
      
      // Calculate distance using Haversine formula
      _distanceToSite = Geolocator.distanceBetween(
        position.latitude,
        position.longitude,
        widget.project.latitude,
        widget.project.longitude,
      ) / 1000; // Convert to km
      
      // Check if within geofence (500m default)
      _isWithinGeofence = _distanceToSite <= 0.5;
      
      setState(() {
        _geofenceStatus = _isWithinGeofence 
            ? '✅ Verified - At site location'
            : '❌ Outside geofence - ${_distanceToSite.toStringAsFixed(2)}km away';
      });
      
    } catch (e) {
      setState(() {
        _geofenceStatus = '⚠️ Geofence verification failed';
      });
    }
  }
  
  Future<void> _takePhoto() async {
    try {
      final picker = ImagePicker();
      final XFile? pickedFile = await picker.pickImage(
        source: ImageSource.camera,
        maxWidth: 1920,
        maxHeight: 1080,
        imageQuality: 85,
      );
      
      if (pickedFile != null) {
        final File imageFile = File(pickedFile.path);
        
        // Add geotag to image metadata (simplified)
        // In production, you'd use a library to embed GPS coordinates in EXIF
        
        setState(() {
          _photos.add(imageFile);
        });
      }
    } catch (e) {
      _showErrorSnackBar('Failed to capture photo');
    }
  }
  
  Future<void> _submitReport() async {
    if (!_isWithinGeofence) {
      _showGeofenceDialog();
      return;
    }
    
    if (_photos.isEmpty) {
      _showErrorSnackBar('Please take at least one site photo');
      return;
    }
    
    setState(() => _isLoading = true);
    
    try {
      // Prepare report data
      final report = {
        'projectId': widget.project.id,
        'latitude': _currentPosition?.latitude,
        'longitude': _currentPosition?.longitude,
        'progress': _progress,
        'comments': _commentsController.text,
        'workDone': _workDoneController.text,
        'workPlanned': _workPlannedController.text,
        'issuesIdentified': _issuesController.text,
        'labourCount': _labourCount,
        'equipmentOnSite': _equipmentController.text,
        'materialsDelivered': _materialsController.text,
        'weatherCondition': _weatherCondition,
        'timestamp': DateTime.now().toIso8601String(),
      };
      
      // Check connectivity
      if (_isOnline) {
        // Submit online
        await _submitOnline(report);
      } else {
        // Save offline
        await _saveOffline(report);
      }
      
      // Show success message
      _showSuccessDialog();
      
    } catch (e) {
      _showErrorSnackBar('Failed to submit report: ${e.toString()}');
    } finally {
      setState(() => _isLoading = false);
    }
  }
  
  Future<void> _submitOnline(Map<String, dynamic> report) async {
    final authProvider = Provider.of<AuthProvider>(context, listen: false);
    final token = await authProvider.getToken();
    
    // Upload photos first
    List<String> photoUrls = [];
    for (var photo in _photos) {
      // In production, implement multipart upload to Cloudinary
      photoUrls.add('https://res.cloudinary.com/demo/image/upload/sample.jpg');
    }
    
    final response = await http.post(
      Uri.parse('${ApiConstants.baseUrl}/reports/submit'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      },
      body: json.encode({
        ...report,
        'photoUrls': photoUrls,
      }),
    );
    
    if (response.statusCode != 201) {
      throw Exception('Failed to submit report');
    }
  }
  
  Future<void> _saveOffline(Map<String, dynamic> report) async {
    await OfflineStorage.saveReport(report, _photos);
  }
  
  void _showGeofenceDialog() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Geofence Violation'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.location_off, color: Colors.red, size: 48),
            const SizedBox(height: 16),
            Text(
              'You are ${_distanceToSite.toStringAsFixed(2)}km away from the project site.',
              style: const TextStyle(fontSize: 16),
            ),
            const SizedBox(height: 8),
            const Text(
              'You must be within 500m of the site to submit a report.',
              style: TextStyle(fontWeight: FontWeight.bold),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }
  
  void _showSuccessDialog() {
    showDialog(
      context: context,
      barrierDismissible: false,
      builder: (context) => AlertDialog(
        title: const Icon(Icons.check_circle, color: Colors.green, size: 64),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'Report Submitted Successfully!',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 8),
            Text(
              _isOnline 
                  ? 'Your report has been synced to HQ.'
                  : 'Your report has been saved offline and will sync automatically when you are online.',
              textAlign: TextAlign.center,
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () {
              Navigator.pop(context);
              Navigator.pop(context, true); // Return with success
            },
            child: const Text('DONE'),
          ),
        ],
      ),
    );
  }
  
  void _showLocationSettingsDialog() {
    showDialog(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Location Required'),
        content: const Text(
          'Maji-Metric needs location access to verify you are at the project site. '
          'Please enable location services in your device settings.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () {
              Geolocator.openAppSettings();
              Navigator.pop(context);
            },
            child: const Text('Open Settings'),
          ),
        ],
      ),
    );
  }
  
  void _showErrorSnackBar(String message) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Row(
          children: [
            const Icon(Icons.error_outline, color: Colors.white),
            const SizedBox(width: 8),
            Expanded(child: Text(message)),
          ],
        ),
        backgroundColor: Colors.red,
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.grey[50],
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Site Report',
              style: GoogleFonts.poppins(fontWeight: FontWeight.w600),
            ),
            Text(
              widget.project.name,
              style: GoogleFonts.poppins(
                fontSize: 12,
                fontWeight: FontWeight.w400,
              ),
            ),
          ],
        ),
        elevation: 0,
        actions: [
          // Offline indicator
          if (!_isOnline)
            Container(
              margin: const EdgeInsets.all(12),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: Colors.orange.shade100,
                borderRadius: BorderRadius.circular(20),
              ),
              child: Row(
                children: [
                  Container(
                    width: 8,
                    height: 8,
                    decoration: const BoxDecoration(
                      color: Colors.orange,
                      shape: BoxShape.circle,
                    ),
                  ),
                  const SizedBox(width: 6),
                  Text(
                    'Offline',
                    style: GoogleFonts.poppins(
                      fontSize: 12,
                      color: Colors.orange.shade900,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
      body: FadeTransition(
        opacity: _fadeAnimation,
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // GPS Status Card
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withOpacity(0.05),
                      blurRadius: 10,
                      offset: const Offset(0, 4),
                    ),
                  ],
                ),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: _isWithinGeofence 
                            ? Colors.green.shade50 
                            : Colors.red.shade50,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(
                        _isWithinGeofence 
                            ? Icons.gps_fixed 
                            : Icons.gps_off,
                        color: _isWithinGeofence 
                            ? Colors.green 
                            : Colors.red,
                        size: 28,
                      ),
                    ),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            _isWithinGeofence 
                                ? 'Location Verified' 
                                : 'Outside Geofence',
                            style: GoogleFonts.poppins(
                              fontWeight: FontWeight.w600,
                              fontSize: 16,
                              color: _isWithinGeofence 
                                  ? Colors.green.shade800 
                                  : Colors.red.shade800,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            'Distance: ${_distanceToSite.toStringAsFixed(2)}km from site',
                            style: GoogleFonts.poppins(
                              fontSize: 14,
                              color: Colors.grey.shade600,
                            ),
                          ),
                          if (_isWithinGeofence)
                            Text(
                              '✓ Geofence verified',
                              style: GoogleFonts.poppins(
                                fontSize: 12,
                                color: Colors.green.shade600,
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              
              const SizedBox(height: 20),
              
              // Progress Section
              Card(
                elevation: 2,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.analytics, color: Theme.of(context).primaryColor),
                          const SizedBox(width: 8),
                          Text(
                            'Project Progress',
                            style: GoogleFonts.poppins(
                              fontWeight: FontWeight.w600,
                              fontSize: 16,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 20),
                      Text(
                        '${_progress.toInt()}% Complete',
                        style: GoogleFonts.poppins(
                          fontWeight: FontWeight.bold,
                          fontSize: 24,
                          color: Theme.of(context).primaryColor,
                        ),
                      ),
                      const SizedBox(height: 16),
                      CustomSlider(
                        value: _progress,
                        min: 0,
                        max: 100,
                        divisions: 20,
                        onChanged: (val) => setState(() => _progress = val),
                        activeColor: Theme.of(context).primaryColor,
                      ),
                    ],
                  ),
                ),
              ),
              
              const SizedBox(height: 20),
              
              // Photos Section
              Card(
                elevation: 2,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Row(
                            children: [
                              Icon(Icons.photo_camera, color: Theme.of(context).primaryColor),
                              const SizedBox(width: 8),
                              Text(
                                'Site Photos',
                                style: GoogleFonts.poppins(
                                  fontWeight: FontWeight.w600,
                                  fontSize: 16,
                                ),
                              ),
                            ],
                          ),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                            decoration: BoxDecoration(
                              color: Colors.blue.shade50,
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(
                              '${_photos.length}/10',
                              style: GoogleFonts.poppins(
                                fontWeight: FontWeight.w600,
                                color: Colors.blue.shade800,
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      
                      PhotoGrid(
                        photos: _photos,
                        onAddPhoto: _takePhoto,
                        onRemovePhoto: (index) {
                          setState(() {
                            _photos.removeAt(index);
                          });
                        },
                      ),
                      
                      if (_photos.isEmpty)
                        Center(
                          child: Padding(
                            padding: const EdgeInsets.all(20),
                            child: Column(
                              children: [
                                Icon(
                                  Icons.add_photo_alternate,
                                  size: 64,
                                  color: Colors.grey.shade400,
                                ),
                                const SizedBox(height: 8),
                                Text(
                                  'Tap + to take site photos',
                                  style: GoogleFonts.poppins(
                                    color: Colors.grey.shade600,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              
              const SizedBox(height: 20),
              
              // Work Description
              Card(
                elevation: 2,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.description, color: Theme.of(context).primaryColor),
                          const SizedBox(width: 8),
                          Text(
                            'Work Description',
                            style: GoogleFonts.poppins(
                              fontWeight: FontWeight.w600,
                              fontSize: 16,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      TextField(
                        controller: _workDoneController,
                        maxLines: 3,
                        decoration: InputDecoration(
                          labelText: 'Work done today',
                          hintText: 'Describe the work completed...',
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          filled: true,
                          fillColor: Colors.grey.shade50,
                        ),
                      ),
                      const SizedBox(height: 16),
                      TextField(
                        controller: _workPlannedController,
                        maxLines: 2,
                        decoration: InputDecoration(
                          labelText: 'Work planned for next visit',
                          hintText: 'What will be done next...',
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          filled: true,
                          fillColor: Colors.grey.shade50,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              
              const SizedBox(height: 20),
              
              // Resources Section
              Card(
                elevation: 2,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.engineering, color: Theme.of(context).primaryColor),
                          const SizedBox(width: 8),
                          Text(
                            'Resources & Conditions',
                            style: GoogleFonts.poppins(
                              fontWeight: FontWeight.w600,
                              fontSize: 16,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      
                      // Labour count
                      Row(
                        children: [
                          const Icon(Icons.people, size: 20),
                          const SizedBox(width: 12),
                          Text('Labour on site:', style: GoogleFonts.poppins()),
                          const Spacer(),
                          IconButton(
                            icon: const Icon(Icons.remove_circle_outline),
                            onPressed: _labourCount > 0
                                ? () => setState(() => _labourCount--)
                                : null,
                          ),
                          Container(
                            width: 40,
                            alignment: Alignment.center,
                            child: Text(
                              '$_labourCount',
                              style: GoogleFonts.poppins(
                                fontSize: 18,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ),
                          IconButton(
                            icon: const Icon(Icons.add_circle_outline),
                            onPressed: () => setState(() => _labourCount++),
                          ),
                        ],
                      ),
                      
                      const Divider(height: 24),
                      
                      // Equipment
                      TextField(
                        controller: _equipmentController,
                        decoration: InputDecoration(
                          labelText: 'Equipment on site',
                          hintText: 'e.g., Excavator (1), Dump truck (2)',
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          filled: true,
                          fillColor: Colors.grey.shade50,
                        ),
                      ),
                      
                      const SizedBox(height: 16),
                      
                      // Materials
                      TextField(
                        controller: _materialsController,
                        decoration: InputDecoration(
                          labelText: 'Materials delivered',
                          hintText: 'e.g., Cement (50 bags), Steel (2 tons)',
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          filled: true,
                          fillColor: Colors.grey.shade50,
                        ),
                      ),
                      
                      const SizedBox(height: 16),
                      
                      // Weather
                      DropdownButtonFormField<String>(
                        value: _weatherCondition,
                        decoration: InputDecoration(
                          labelText: 'Weather condition',
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          filled: true,
                          fillColor: Colors.grey.shade50,
                        ),
                        items: _weatherOptions.map((String condition) {
                          return DropdownMenuItem<String>(
                            value: condition,
                            child: Row(
                              children: [
                                Icon(
                                  _getWeatherIcon(condition),
                                  size: 18,
                                  color: Colors.amber.shade700,
                                ),
                                const SizedBox(width: 8),
                                Text(condition),
                              ],
                            ),
                          );
                        }).toList(),
                        onChanged: (String? newValue) {
                          setState(() {
                            _weatherCondition = newValue!;
                          });
                        },
                      ),
                    ],
                  ),
                ),
              ),
              
              const SizedBox(height: 20),
              
              // Issues Section
              Card(
                elevation: 2,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(16),
                ),
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.warning, color: Colors.orange.shade700),
                          const SizedBox(width: 8),
                          Text(
                            'Issues & Concerns',
                            style: GoogleFonts.poppins(
                              fontWeight: FontWeight.w600,
                              fontSize: 16,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      TextField(
                        controller: _issuesController,
                        maxLines: 4,
                        decoration: InputDecoration(
                          hintText: 'Describe any issues, delays, or concerns...',
                          border: OutlineInputBorder(
                            borderRadius: BorderRadius.circular(12),
                          ),
                          filled: true,
                          fillColor: Colors.grey.shade50,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              
              const SizedBox(height: 32),
              
              // Submit Button
              Container(
                width: double.infinity,
                height: 56,
                margin: const EdgeInsets.only(bottom: 16),
                child: ElevatedButton.icon(
                  onPressed: _isLoading ? null : _submitReport,
                  icon: _isLoading
                      ? const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(
                            strokeWidth: 2,
                            color: Colors.white,
                          ),
                        )
                      : const Icon(Icons.gps_fixed),
                  label: Text(
                    _isLoading 
                        ? 'SUBMITTING...' 
                        : _isWithinGeofence 
                            ? 'VERIFY GPS & SUBMIT REPORT' 
                            : 'CANNOT SUBMIT - OUTSIDE GEOFENCE',
                    style: GoogleFonts.poppins(
                      fontSize: 16,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: _isWithinGeofence 
                        ? Theme.of(context).primaryColor 
                        : Colors.grey,
                    foregroundColor: Colors.white,
                    disabledBackgroundColor: Colors.grey.shade400,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                    ),
                    elevation: 4,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
  
  IconData _getWeatherIcon(String condition) {
    switch (condition) {
      case 'Sunny':
        return Icons.wb_sunny;
      case 'Cloudy':
        return Icons.cloud;
      case 'Rainy':
        return Icons.beach_access;
      case 'Windy':
        return Icons.air;
      case 'Dusty':
        return Icons.blur_on;
      case 'Hot':
        return Icons.whatshot;
      default:
        return Icons.wb_cloudy;
    }
  }
}