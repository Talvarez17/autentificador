import { Component, ElementRef, OnInit, ViewChild, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import * as faceapi from 'face-api.js';

@Component({
  selector: 'app-face-recognition',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './face-recognition.html',
  styleUrls: ['./face-recognition.css']
})

export class FaceRecognitionComponent implements OnInit, OnDestroy {
  @ViewChild('videoElement') videoElement!: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasElement') canvasElement!: ElementRef<HTMLCanvasElement>;
  @ViewChild('referenceImage') referenceImage!: ElementRef<HTMLImageElement>;

  loading: boolean = true;
  stream: MediaStream | null = null;
  detectionInterval: any;
  isVideoReady: boolean = false;
  
  referenceDescriptor: Float32Array | null = null;
  referenceImageLoaded: boolean = false;
  matchFound: boolean = false;
  matchDistance: number = 0;
  
  consecutiveMatches: number = 0;
  matchStartTime: number | null = null;
  verificationTime: number = 0;
  isVerified: boolean = false;
  
  private readonly MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model';
  private readonly MATCH_THRESHOLD = 0.45;
  private readonly VERIFICATION_DURATION = 3000;

  constructor() { }

  ngOnInit(): void {
    this.loadModels();
  }

  ngOnDestroy(): void {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
    }
    if (this.detectionInterval) {
      clearInterval(this.detectionInterval);
    }
  }

  // Carga todos los modelos necesarios para reconocimiento facial
  private async loadModels(): Promise<void> {
    try {
      console.log('Iniciando carga de modelos desde CDN:', this.MODEL_URL);
      
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(this.MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(this.MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(this.MODEL_URL)
      ]);
      
      this.loading = false;
      console.log('Todos los modelos cargados con éxito desde CDN.');
      
      this.startVideo();
    } catch (error) {
      console.error('Error al cargar los modelos de face-api.js:', error);
      this.loading = false;
      alert('Error al cargar los modelos desde CDN. Verifica tu conexión a internet.');
    }
  }

  // Maneja la carga de la imagen de referencia
  async onReferenceImageSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    
    if (input.files && input.files[0]) {
      const file = input.files[0];
      const reader = new FileReader();
      
      reader.onload = async (e: ProgressEvent<FileReader>) => {
        if (e.target?.result) {
          this.referenceImage.nativeElement.src = e.target.result as string;
          
          this.referenceImage.nativeElement.onload = async () => {
            await this.extractReferenceDescriptor();
          };
        }
      };
      
      reader.readAsDataURL(file);
    }
  }

  // Extrae el descriptor facial de la imagen de referencia
  private async extractReferenceDescriptor(): Promise<void> {
    try {
      const img = this.referenceImage.nativeElement;
      
      console.log('Procesando imagen de referencia...');
      
      const detection = await faceapi
        .detectSingleFace(img)
        .withFaceLandmarks()
        .withFaceDescriptor();
      
      if (detection) {
        this.referenceDescriptor = detection.descriptor;
        this.referenceImageLoaded = true;
        this.resetVerification();
        console.log('Descriptor facial extraído con éxito');
        console.log('Descriptor:', this.referenceDescriptor);
      } else {
        alert('No se detectó ningún rostro en la imagen. Por favor, sube una imagen clara de tu rostro.');
        this.referenceImageLoaded = false;
      }
    } catch (error) {
      console.error('Error al procesar la imagen de referencia:', error);
      alert('Error al procesar la imagen. Intenta con otra imagen.');
    }
  }

  // Reinicia el proceso de verificación
  private resetVerification(): void {
    this.consecutiveMatches = 0;
    this.matchStartTime = null;
    this.verificationTime = 0;
    this.isVerified = false;
  }

  // Reinicia el proceso completo
  resetProcess(): void {
    this.resetVerification();
    this.referenceImageLoaded = false;
    this.referenceDescriptor = null;
    this.matchFound = false;
    this.matchDistance = 0;
  }

  // Inicializa la cámara web
  private async startVideo(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ 
        video: { 
          width: { ideal: 640 }, 
          height: { ideal: 480 },
          facingMode: 'user'
        } 
      });
      
      const video = this.videoElement.nativeElement;
      video.srcObject = this.stream;
      
      video.addEventListener('playing', () => {
        console.log('Video está reproduciendo');
        this.isVideoReady = true;
      });
      
    } catch (err) {
      console.error('Error al acceder a la cámara:', err);
      alert('No se pudo acceder a la cámara. Asegúrate de dar los permisos.');
    }
  }

  // Se llama cuando el video ya ha cargado sus metadatos
  onVideoLoaded(): void {
    const video = this.videoElement.nativeElement;
    const canvas = this.canvasElement.nativeElement;
    
    console.log('Video metadata cargada');
    console.log('Video dimensions:', video.videoWidth, 'x', video.videoHeight);
    
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      
      console.log('Canvas dimensions:', canvas.width, 'x', canvas.height);
      
      if (this.detectionInterval) {
        clearInterval(this.detectionInterval);
      }
      
      setTimeout(() => {
        this.detectionInterval = setInterval(() => this.detectFaces(), 100);
      }, 1000);
    } else {
      console.warn('Dimensiones del video aún no disponibles, reintentando...');
      setTimeout(() => this.onVideoLoaded(), 500);
    }
  }

  // Función principal para la detección y reconocimiento facial
  private async detectFaces(): Promise<void> {
    const video = this.videoElement.nativeElement;
    const canvas = this.canvasElement.nativeElement;

    if (!this.isVideoReady || 
        video.paused || 
        video.ended || 
        this.loading ||
        video.videoWidth === 0 ||
        video.videoHeight === 0) {
      return;
    }

    try {
      const detections = await faceapi
        .detectAllFaces(video, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.5 }))
        .withFaceLandmarks()
        .withFaceDescriptors();

      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }

      const displaySize = { 
        width: video.videoWidth, 
        height: video.videoHeight 
      };
      
      const resizedDetections = faceapi.resizeResults(detections, displaySize);

      const context = canvas.getContext('2d');
      if (context) {
        context.clearRect(0, 0, canvas.width, canvas.height);
        
        let currentFrameMatch = false;
        
        if (resizedDetections.length > 0) {
          resizedDetections.forEach(detection => {
            let boxColor = '#00ff00';
            let label = 'Desconocido';
            
            if (this.referenceDescriptor && this.referenceImageLoaded && !this.isVerified) {
              const distance = faceapi.euclideanDistance(
                this.referenceDescriptor, 
                detection.descriptor
              );
              
              this.matchDistance = distance;
              
              if (distance < this.MATCH_THRESHOLD) {
                boxColor = '#00ff00';
                label = `Coincidencia (${(100 - distance * 100).toFixed(1)}%)`;
                currentFrameMatch = true;
                
                if (this.matchStartTime === null) {
                  this.matchStartTime = Date.now();
                  console.log('Inicio de verificación');
                }
                
                const elapsed = Date.now() - this.matchStartTime;
                this.verificationTime = Math.min(elapsed, this.VERIFICATION_DURATION);
                
                if (elapsed >= this.VERIFICATION_DURATION && !this.isVerified) {
                  this.isVerified = true;
                  console.log('¡Usuario verificado exitosamente!');
                  alert('¡Verificación exitosa! El usuario ha sido identificado correctamente.');
                }
                
              } else {
                boxColor = '#ff0000';
                label = `No coincide (${distance.toFixed(2)})`;
              }
            }
            
            const box = detection.detection.box;
            context.strokeStyle = boxColor;
            context.lineWidth = 3;
            context.strokeRect(box.x, box.y, box.width, box.height);
            
            context.fillStyle = boxColor;
            context.fillRect(box.x, box.y - 30, box.width, 30);
            context.fillStyle = '#000';
            context.font = '16px Arial';
            context.fillText(label, box.x + 5, box.y - 10);
          });
        }
        
        this.matchFound = currentFrameMatch;
        
        if (!currentFrameMatch && !this.isVerified) {
          this.matchStartTime = null;
          this.verificationTime = 0;
        }
      }
    } catch (error) {
      console.error('Error en la detección de rostros:', error);
    }
  }

  // Calcula el porcentaje de verificación
  getVerificationPercentage(): number {
    return (this.verificationTime / this.VERIFICATION_DURATION) * 100;
  }
}