import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Plus } from "lucide-react";
import Footer from "../components/Footer";
import Header from "../components/Header";
import { getEventById } from "../data/eventsData";

export default function EventDetail() {
  const { id } = useParams();
  const [isAdded, setIsAdded] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const event = id ? getEventById(id) : null;

  if (!event) {
    return (
      <div className="bg-white min-h-screen text-black flex items-center justify-center">
        <h1 className="text-2xl">Событие не найдено</h1>
      </div>
    );
  }

  return (
    <div className="bg-white min-h-screen text-black font-sans flex flex-col">
      <Header />
      
      <main className="flex-1 w-full pt-24 md:pt-32 pb-24">
        
        {/* Top Image Banner */}
        <div className="w-full h-[50vh] min-h-[400px] relative">
          <img 
            src={event.image} 
            alt={event.title} 
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-white via-white/40 to-transparent"></div>
        </div>

        {/* Content Area */}
        <div className="w-full max-w-[1200px] mx-auto px-4 md:px-6 relative -mt-24">
          
          <Link to="/events" className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-widest hover:text-black transition-colors mb-8 relative z-10 drop-shadow-md">
            <ArrowLeft className="w-4 h-4" /> Назад к событиям
          </Link>

          <div className="bg-white border border-black/5 rounded-3xl p-6 md:p-12 relative z-10 backdrop-blur-sm">
            
            <div className="flex flex-col md:flex-row justify-between items-start gap-8 mb-12">
              <div>
                <span className="bg-transparent border border-black/10 text-black/80 text-[10px] md:text-xs font-bold px-4 py-1.5 rounded-full uppercase tracking-wider mb-6 inline-block">
                  {event.category}
                </span>
                <h1 className="text-[36px] md:text-[56px] lg:text-[72px] leading-[0.9] font-black uppercase tracking-tight text-black break-words max-w-2xl">
                  {event.title}
                </h1>
              </div>
              
              <Link 
                to="/auth"
                className="flex items-center gap-2 font-bold px-6 py-3 rounded-full transition-all uppercase tracking-widest text-xs md:text-sm shrink-0 border bg-transparent text-black border-black/10 hover:border-black hover:text-black"
              >
                <Plus className="w-4 h-4" />
                Добавить в маршрут
              </Link>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 md:gap-16 mt-8 md:mt-16">
              <div className="lg:col-span-2">
                <h3 className="text-xl md:text-2xl font-bold uppercase text-black mb-6">О событии</h3>
                <p className="text-black/80 text-base md:text-lg leading-relaxed font-normal max-w-3xl">
                  {event.description}
                </p>
              </div>
              
              <div className="space-y-8 bg-white p-8 md:p-10 rounded-2xl border border-black/5">
                <div>
                  <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-2 md:mb-3">Локация</h4>
                  <p className="text-lg md:text-xl font-bold text-black leading-tight">{event.location || "Уточняется"}</p>
                </div>
                <div>
                  <h4 className="text-[10px] text-gray-500 uppercase tracking-widest font-bold mb-2 md:mb-3">Вход</h4>
                  <p className="text-lg md:text-xl text-black font-bold uppercase tracking-widest">{event.price || "БЕСПЛАТНО"}</p>
                </div>
              </div>
            </div>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
